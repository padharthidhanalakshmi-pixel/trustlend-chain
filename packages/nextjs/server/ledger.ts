import { RISK_ENUM, loanIdFromReceipt, partyId, readLoan, send } from "./chain";
import { createAdminClient } from "./supabaseAdmin";
import type { EventCheck, LedgerEvent, LedgerKind, LedgerVerification, Loan } from "@/types/app";
import "server-only";
import { type Hex, keccak256, toHex } from "viem";

export const GENESIS = `0x${"0".repeat(64)}` as Hex;

/** Deterministic JSON (sorted keys) so the same content always hashes the same. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter(k => obj[k] !== undefined)
    .sort()
    .map(k => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(",")}}`;
}

export function eventHash(e: { loan_id: string; seq: number; kind: string; payload: unknown; prev_hash: string }) {
  return keccak256(
    toHex(canonical({ loan_id: e.loan_id, seq: e.seq, kind: e.kind, payload: e.payload, prev_hash: e.prev_hash })),
  );
}

const db = () => createAdminClient();

export async function listEvents(loanId: string) {
  const { data, error } = await db().from("ledger_events").select("*").eq("loan_id", loanId).order("seq");
  if (error) throw error;
  return data as LedgerEvent[];
}

/** Appends a hash-linked event. The ledger is append-only: nothing in the app updates a payload. */
export async function appendEvent(
  loanId: string,
  kind: LedgerKind,
  payload: Record<string, unknown>,
  actor: { id: string; role: string },
) {
  const { data: last } = await db()
    .from("ledger_events")
    .select("seq,hash")
    .eq("loan_id", loanId)
    .order("seq", { ascending: false })
    .limit(1)
    .maybeSingle();
  const seq = (last?.seq ?? 0) + 1;
  const prev_hash = last?.hash ?? GENESIS;
  const body = { ...payload, at: new Date().toISOString() };
  const hash = eventHash({ loan_id: loanId, seq, kind, payload: body, prev_hash });
  const { data, error } = await db()
    .from("ledger_events")
    .insert({ loan_id: loanId, seq, kind, payload: body, prev_hash, hash, actor_id: actor.id, actor_role: actor.role })
    .select()
    .single();
  if (error) throw error;
  return data as LedgerEvent;
}

export async function logCall(c: {
  loan_id?: string | null;
  actor_id?: string | null;
  action: string;
  args?: Record<string, unknown>;
  status: "success" | "reverted";
  error?: string | null;
  tx_hash?: string | null;
}) {
  await db().from("contract_calls").insert(c);
}

/** Maps a ledger event to the contract call that anchors it on-chain. */
function callFor(e: LedgerEvent, loan: Loan, chainId: bigint | null) {
  const p = e.payload as Record<string, never>;
  const h = e.hash as Hex;
  const need = () => {
    if (chainId === null) throw new Error("Loan is not on-chain yet");
    return chainId;
  };
  switch (e.kind) {
    case "applied":
      return {
        fn: "applyLoan",
        args: [partyId(loan.borrower_id), BigInt(loan.amount), loan.tenure_months, h],
      } as const;
    case "risk_assessed":
      return {
        fn: "recordRisk",
        args: [need(), p.score as number, RISK_ENUM[p.category as keyof typeof RISK_ENUM], h],
      } as const;
    case "approved":
      return {
        fn: "approveLoan",
        args: [need(), partyId(p.lender_id), (p.chain_rate_bps ?? p.rate_bps) as number, h],
      } as const;
    case "rejected":
      return { fn: "rejectLoan", args: [need(), partyId(p.lender_id), h] } as const;
    case "agreement_stored":
      return { fn: "storeAgreement", args: [need(), p.cid as string, h] } as const;
    case "disbursed":
      return { fn: "disburse", args: [need(), partyId(p.lender_id), h] } as const;
    case "repaid":
      return { fn: "repay", args: [need(), BigInt(p.amount as number), h] } as const;
    case "document_stored":
      return { fn: "recordDocument", args: [need(), h] } as const;
  }
}

const locks = new Map<string, Promise<void>>();

/**
 * Pushes this loan's not-yet-anchored events to the contract, strictly in order.
 * Safe to call repeatedly and from several places; events are claimed before sending.
 */
export function syncLoan(loanId: string): Promise<void> {
  const running = locks.get(loanId);
  if (running) return running;
  const p = doSync(loanId).finally(() => locks.delete(loanId));
  locks.set(loanId, p);
  return p;
}

async function doSync(loanId: string) {
  for (;;) {
    const { data: loan } = await db().from("loans").select("*").eq("id", loanId).single();
    const events = await listEvents(loanId);
    const next = events.find(e => e.onchain_status !== "confirmed");
    if (!loan || !next) return;
    if (next.onchain_status === "failed") return; // needs a human; later events must not jump the queue

    // A crashed sender may leave "sending" with no hash: retry after 2 minutes.
    if (next.onchain_status === "sending") {
      const stale = Date.now() - new Date(next.created_at).getTime() > 120_000 && !next.tx_hash;
      if (!stale) return;
    } else {
      const { data: claimed } = await db()
        .from("ledger_events")
        .update({ onchain_status: "sending" })
        .eq("id", next.id)
        .eq("onchain_status", "pending")
        .select("id");
      if (!claimed?.length) return;
    }

    const chainId = loan.chain_loan_id === null ? null : BigInt(loan.chain_loan_id);
    try {
      const call = callFor(next, loan as Loan, chainId);
      const { hash, receipt } = await send(call.fn, call.args, async h => {
        await db().from("ledger_events").update({ tx_hash: h }).eq("id", next.id);
      });
      if (next.kind === "applied") {
        const id = loanIdFromReceipt(receipt);
        if (id !== null) await db().from("loans").update({ chain_loan_id: id }).eq("id", loanId);
      }
      await db()
        .from("ledger_events")
        .update({ onchain_status: "confirmed", tx_hash: hash, onchain_error: null })
        .eq("id", next.id);
      await logCall({
        loan_id: loanId,
        actor_id: next.actor_id,
        action: call.fn,
        args: { ledgerSeq: next.seq, eventHash: next.hash },
        status: "success",
        tx_hash: hash,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await db()
        .from("ledger_events")
        .update({ onchain_status: "failed", onchain_error: msg.slice(0, 500) })
        .eq("id", next.id);
      return;
    }
  }
}

/** Re-queues a failed event (admin action). */
export async function retryFailed(loanId: string) {
  await db()
    .from("ledger_events")
    .update({ onchain_status: "pending", onchain_error: null })
    .eq("loan_id", loanId)
    .eq("onchain_status", "failed");
}

/** Recomputes every hash and link, then compares with what the smart contract stored. */
export async function verifyLoan(loanId: string): Promise<LedgerVerification> {
  const events = await listEvents(loanId);
  const { data: loan } = await db().from("loans").select("chain_loan_id").eq("id", loanId).single();

  let onchainHashes: readonly Hex[] = [];
  let onchainHead: Hex | null = null;
  if (loan?.chain_loan_id) {
    const r = await readLoan(loan.chain_loan_id);
    onchainHashes = r.hashes;
    onchainHead = r.loan.ledgerHead as Hex;
  }

  const checks: EventCheck[] = events.map((e, i) => {
    const hashValid = eventHash(e) === e.hash;
    const linkValid = e.prev_hash === (i === 0 ? GENESIS : events[i - 1].hash);
    const onchain = onchainHashes[e.seq - 1];
    const onchainMatch = onchain === undefined ? null : onchain.toLowerCase() === e.hash.toLowerCase();
    return {
      seq: e.seq,
      kind: e.kind,
      hashValid,
      linkValid,
      onchainMatch,
      ok: hashValid && linkValid && onchainMatch !== false,
    };
  });

  // Fold the database hashes the same way the contract does and compare heads.
  let recomputed: Hex | null = null;
  if (onchainHashes.length) {
    recomputed = GENESIS;
    for (const e of events.slice(0, onchainHashes.length))
      recomputed = keccak256(`${recomputed}${e.hash.slice(2)}` as Hex);
  }
  const headMatch = onchainHead && recomputed ? onchainHead.toLowerCase() === recomputed.toLowerCase() : null;

  return {
    ok: checks.every(c => c.ok) && headMatch !== false,
    checks,
    onchain: { head: onchainHead, recomputedHead: recomputed, headMatch, count: onchainHashes.length },
    verifiedAt: new Date().toISOString(),
  };
}
