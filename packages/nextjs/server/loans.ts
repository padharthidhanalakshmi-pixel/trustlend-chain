import { after } from "next/server";
import { buildAgreementPdf } from "./agreement";
import { ContractRevert, partyId, simulate } from "./chain";
import { applicantFor, creditHistory, hasOverdue, limitInUse, paymentsByLoan, reviewLimitAfterClose } from "./credit";
import { mailUser } from "./email";
import { explain } from "./explain";
import { HttpError } from "./http";
import { ensureParty } from "./identity";
import { appendEvent, canonical, logCall, syncLoan } from "./ledger";
import { pushNotice, pushToRole } from "./notifications";
import { pinFile } from "./pinata";
import { displayName } from "./roles";
import { createAdminClient } from "./supabaseAdmin";
import { MODEL, predict, suggestedRateBps } from "@/lib/risk";
import { chainTerms, tenureByCode, totalDue as totalDueFor } from "@/lib/tenure";
import type { Applicant, Loan, LoanProduct, Profile, RiskResult } from "@/types/app";
import { createHash } from "node:crypto";
import "server-only";
import { type Hex, keccak256, toHex } from "viem";

const db = () => createAdminClient();
const DRY_RUN_HASH = keccak256(toHex("trustlend:simulation"));
export const MODEL_HASH = keccak256(toHex(canonical(MODEL)));

const LOAN_SELECT =
  "*, borrower:profiles!loans_borrower_id_fkey(full_name,email), lender:profiles!loans_lender_id_fkey(full_name,email), product:loan_products(name)";

export async function getLoan(id: string) {
  const { data } = await db().from("loans").select(LOAN_SELECT).eq("id", id).maybeSingle();
  if (!data) throw new HttpError(404, "Loan not found.");
  return data as Loan;
}

export async function listLoans(profile: Profile) {
  let q = db().from("loans").select(LOAN_SELECT).order("created_at", { ascending: false });
  if (profile.role === "borrower") q = q.eq("borrower_id", profile.id);
  const { data, error } = await q;
  if (error) throw error;
  return data as Loan[];
}

/** Borrowers see only their own loans; lenders, admins and auditors see all. */
export async function loadForUser(profile: Profile, id: string) {
  const loan = await getLoan(id);
  if (profile.role === "borrower" && loan.borrower_id !== profile.id) throw new HttpError(404, "Loan not found.");
  return loan;
}

/** Runs the contract rule check; on failure logs the reverted attempt and returns a 422 with the reason. */
async function guard(loanId: string | null, actor: Profile, action: string, args: readonly unknown[], meta: object) {
  try {
    await simulate(action as never, args);
  } catch (e) {
    if (e instanceof ContractRevert) {
      await logCall({
        loan_id: loanId,
        actor_id: actor.id,
        action,
        args: { ...meta },
        status: "reverted",
        error: `${e.errorName}: ${e.message}`,
      });
      throw new HttpError(422, `Smart contract rejected this: ${e.message}`);
    }
    throw e;
  }
}

/** Waits until earlier events are on-chain so the contract sees the loan's current state. */
async function chainReady(loan: Loan) {
  await syncLoan(loan.id);
  const fresh = await getLoan(loan.id);
  const { data: failed } = await db()
    .from("ledger_events")
    .select("seq,onchain_error")
    .eq("loan_id", loan.id)
    .eq("onchain_status", "failed")
    .limit(1);
  if (failed?.length) throw new HttpError(409, `An earlier event failed on-chain: ${failed[0].onchain_error}`);
  if (fresh.chain_loan_id === null)
    throw new HttpError(409, "The loan is still being written to the blockchain. Try again in a few seconds.");
  return fresh;
}

const background = (loanId: string) => after(() => syncLoan(loanId).catch(console.error));

/** In-app notice + email (sent after the response so the action stays fast). */
async function notify(userId: string, subject: string, body: string, href?: string) {
  await pushNotice(userId, { kind: "loan", title: subject, body: body.replace(/<[^>]+>/g, ""), href });
  after(() => mailUser(userId, subject, body, href ? { label: "Open in TrustLend", href } : undefined));
}

// ───────────── borrower: apply ─────────────

const RANGES: Record<keyof Applicant, [number, number]> = {
  monthly_income: [5_000, 1_000_000],
  existing_emi: [0, 1_000_000],
  on_time_ratio: [0, 1],
  missed_payments_12m: [0, 24],
  employment_years: [0, 50],
  credit_utilization: [0, 1],
  savings_months: [0, 120],
};

export async function applyForLoan(
  profile: Profile,
  input: {
    product_id: string;
    amount: number;
    tenure?: string; // "7d" | "15d" | "1m" | … (see lib/tenure.ts)
    tenure_months?: number;
    purpose?: string;
    applicant?: Applicant;
  },
) {
  if (profile.kyc_status !== "verified")
    throw new HttpError(403, "Complete identity verification (KYC) before borrowing.");
  const { data: product } = await db().from("loan_products").select("*").eq("id", input.product_id).maybeSingle();
  const p = product as LoanProduct | null;
  if (!p?.active) throw new HttpError(400, "Choose an active loan product.");
  const amount = Math.round(Number(input.amount));
  const option = input.tenure ? tenureByCode(input.tenure) : undefined;
  if (input.tenure && !option) throw new HttpError(400, "Choose a repayment period.");
  const tenureDays = option?.days ?? null;
  const tenure = option ? (option.months ?? 1) : Math.round(Number(input.tenure_months));
  if (!(amount >= p.min_amount && amount <= p.max_amount))
    throw new HttpError(400, `Amount must be between ₹${p.min_amount} and ₹${p.max_amount} for ${p.name}.`);
  if (!(tenure >= 1 && tenure <= p.max_tenure)) throw new HttpError(400, `Tenure must be 1–${p.max_tenure} months.`);

  // The model's inputs come from the verified profile plus the repayment history observed on the platform.
  const history = await creditHistory(profile.id);
  const applicant = applicantFor(profile, history);
  for (const [k, [lo, hi]] of Object.entries(RANGES) as [keyof Applicant, [number, number]][])
    applicant[k] = Math.min(hi, Math.max(lo, applicant[k]));
  if (hasOverdue(history.loans, await paymentsByLoan(profile.id)))
    throw new HttpError(403, "You have an overdue EMI. Pay it first to borrow again.");
  const available = Number(profile.credit_limit ?? 0) - limitInUse(history.loans);
  if (amount > available)
    throw new HttpError(
      400,
      `That's more than your available limit of ₹${Math.max(0, available).toLocaleString("en-IN")}.`,
    );

  await ensureParty(profile);
  await guard(null, profile, "applyLoan", [partyId(profile.id), BigInt(amount), tenure, DRY_RUN_HASH], {
    amount,
    tenure,
  });

  // Real model inference (lib/risk.ts runs the logistic regression trained in ml/train.py).
  const r = predict(applicant, amount, tenure);
  const words = await explain(r.category, r.pd, r.factors);
  const risk: RiskResult = {
    ...r,
    explanation: words.text,
    explanation_source: words.source,
    model_version: MODEL.version,
    model_hash: MODEL_HASH,
    suggested_rate_bps: suggestedRateBps(r.category, p.base_rate_bps),
  };

  const { data: loan, error } = await db()
    .from("loans")
    .insert({
      borrower_id: profile.id,
      product_id: p.id,
      amount,
      tenure_months: tenure,
      tenure_days: tenureDays,
      purpose: input.purpose?.slice(0, 200) || null,
      applicant,
      risk,
      status: "assessed",
    })
    .select()
    .single();
  if (error) throw error;

  const actor = { id: profile.id, role: profile.role };
  await appendEvent(
    loan.id,
    "applied",
    { ref: loan.ref, amount, tenure_months: tenure, tenure_days: tenureDays, product: p.name, applicant },
    actor,
  );
  await appendEvent(
    loan.id,
    "risk_assessed",
    {
      score: r.score,
      category: r.category,
      pd: r.pd,
      top_factors: r.factors.slice(0, 3).map(f => ({ key: f.key, contribution: f.contribution })),
      model_version: MODEL.version,
      model_hash: MODEL_HASH,
    },
    { id: "00000000-0000-0000-0000-000000000000", role: "ai-model" },
  );
  await notify(
    profile.id,
    `Application ${loan.ref} received`,
    `We received your application for <b>₹${amount.toLocaleString("en-IN")}</b>. Our AI model scored it <b>${r.category} risk</b> (score ${r.score}) and it is now with a lender for a decision.`,
    `/loans/${loan.id}`,
  );
  await pushToRole("lender", {
    kind: "loan",
    title: `New application ${loan.ref}`,
    body: `₹${amount.toLocaleString("en-IN")} · ${p.name} · AI risk ${r.category} (score ${r.score}). Waiting for a decision.`,
    href: `/loans/${loan.id}`,
  });
  background(loan.id);
  return loan as Loan;
}

// ───────────── lender: decide ─────────────

export async function decide(
  profile: Profile,
  loanId: string,
  input: { decision: "approve" | "reject"; reason: string; rate_bps?: number },
) {
  const reason = String(input.reason ?? "").trim();
  if (reason.length < 3) throw new HttpError(400, "Give a reason for the decision.");
  let loan = await getLoan(loanId);
  if (loan.status !== "assessed") throw new HttpError(409, `This loan is already ${loan.status}.`);

  await ensureParty(profile);
  loan = await chainReady(loan);
  const chainId = BigInt(loan.chain_loan_id!);
  const actor = { id: profile.id, role: profile.role };

  if (input.decision === "reject") {
    await guard(loan.id, profile, "rejectLoan", [chainId, partyId(profile.id), DRY_RUN_HASH], { reason });
    await db()
      .from("loans")
      .update({
        status: "rejected",
        lender_id: profile.id,
        decision_reason: reason,
        updated_at: new Date().toISOString(),
      })
      .eq("id", loan.id);
    await appendEvent(loan.id, "rejected", { lender_id: profile.id, reason }, actor);
    await notify(
      loan.borrower_id,
      `Update on loan ${loan.ref}`,
      `Your application was not approved. Reason: ${escape(reason)}`,
      `/loans/${loan.id}`,
    );
    background(loan.id);
    return getLoan(loan.id);
  }

  const rate = Math.round(Number(input.rate_bps ?? loan.risk?.suggested_rate_bps ?? 1200));
  if (!(rate >= 0 && rate <= 3600)) throw new HttpError(400, "Interest rate must be 0–36%.");
  // Short (days) loans go on-chain as one period with the annual rate pro-rated, so totals always match.
  const chainRate = chainTerms(rate, loan).rateBps;
  await guard(loan.id, profile, "approveLoan", [chainId, partyId(profile.id), chainRate, DRY_RUN_HASH], {
    rate_bps: rate,
    reason,
  });

  const totalDue = totalDueFor(Number(loan.amount), rate, loan); // same formula as the contract
  await db()
    .from("loans")
    .update({
      status: "approved",
      lender_id: profile.id,
      decision_reason: reason,
      rate_bps: rate,
      total_due: totalDue,
      updated_at: new Date().toISOString(),
    })
    .eq("id", loan.id);
  const approved = await appendEvent(
    loan.id,
    "approved",
    { lender_id: profile.id, rate_bps: rate, chain_rate_bps: chainRate, total_due: totalDue, reason },
    actor,
  );

  // Generate the agreement, pin it to IPFS, and record its CID (required before disbursement).
  const fresh = await getLoan(loan.id);
  const { bytes, sha256 } = await buildAgreementPdf(
    fresh,
    {
      borrowerName: displayName(fresh.borrower ?? { full_name: null, email: null }),
      borrowerParty: partyId(fresh.borrower_id),
      lenderName: displayName(profile),
      lenderParty: partyId(profile.id),
    },
    approved.hash,
  );
  const name = `agreement-${fresh.ref}.pdf`;
  const pinned = await pinFile(new File([bytes as BlobPart], name, { type: "application/pdf" }), {
    loan: fresh.ref,
    kind: "agreement",
  });
  await db().from("documents").insert({
    loan_id: loan.id,
    owner_id: profile.id,
    kind: "agreement",
    name,
    cid: pinned.cid,
    sha256,
    size: pinned.size,
    mime: "application/pdf",
  });
  await db().from("loans").update({ agreement_cid: pinned.cid }).eq("id", loan.id);
  await appendEvent(loan.id, "agreement_stored", { cid: pinned.cid, sha256, name }, actor);
  await notify(
    loan.borrower_id,
    `Loan ${loan.ref} approved`,
    `Your loan of ₹${loan.amount.toLocaleString("en-IN")} was approved at ${(rate / 100).toFixed(2)}% p.a. The agreement is stored on IPFS (CID ${pinned.cid}).`,
    `/loans/${loan.id}`,
  );
  background(loan.id);
  return getLoan(loan.id);
}

// ───────────── lender: disburse ─────────────

export async function disburse(profile: Profile, loanId: string) {
  let loan = await getLoan(loanId);
  if (loan.lender_id !== profile.id) throw new HttpError(403, "Only the approving lender can disburse this loan.");
  loan = await chainReady(loan);
  await guard(loan.id, profile, "disburse", [BigInt(loan.chain_loan_id!), partyId(profile.id), DRY_RUN_HASH], {});
  const now = new Date().toISOString();
  await db().from("loans").update({ status: "disbursed", disbursed_at: now, updated_at: now }).eq("id", loan.id);
  await db().from("payments").insert({
    user_id: loan.borrower_id,
    loan_id: loan.id,
    kind: "disbursal",
    direction: "in",
    amount: loan.amount,
    method: "wallet",
    method_detail: "Credited to TrustLend balance",
  });
  await appendEvent(
    loan.id,
    "disbursed",
    { lender_id: profile.id, amount: loan.amount },
    { id: profile.id, role: profile.role },
  );
  await notify(
    loan.borrower_id,
    `Loan ${loan.ref} disbursed`,
    `₹${loan.amount.toLocaleString("en-IN")} in demo credits has been disbursed to your TrustLend wallet.`,
    `/loans/${loan.id}`,
  );
  background(loan.id);
  return getLoan(loan.id);
}

// ───────────── borrower: repay ─────────────

export async function repay(
  profile: Profile,
  loanId: string,
  rawAmount: number,
  /** Credits for this payment were just broadcast and aren't mined yet: skip the dry-run (it would see no balance).
   * The contract still enforces the repayment when the queued transaction runs. */
  opts: { funded?: boolean } = {},
) {
  let loan = await getLoan(loanId);
  if (loan.borrower_id !== profile.id) throw new HttpError(403, "Only the borrower can repay this loan.");
  const amount = Math.round(Number(rawAmount));
  loan = await chainReady(loan);
  if (!(amount > 0)) throw new HttpError(400, "Enter an amount.");
  if (amount > Number(loan.total_due) - Number(loan.repaid)) throw new HttpError(400, "That is more than you owe.");
  if (!opts.funded)
    await guard(loan.id, profile, "repay", [BigInt(loan.chain_loan_id!), BigInt(amount), DRY_RUN_HASH], { amount });

  const repaid = Number(loan.repaid) + amount;
  const outstanding = Number(loan.total_due) - repaid;
  await db()
    .from("loans")
    .update({ repaid, status: outstanding === 0 ? "closed" : "disbursed", updated_at: new Date().toISOString() })
    .eq("id", loan.id);
  await appendEvent(
    loan.id,
    "repaid",
    { amount, repaid_total: repaid, outstanding },
    { id: profile.id, role: profile.role },
  );
  if (outstanding === 0) await reviewLimitAfterClose(profile.id, loan.id);
  background(loan.id);
  return getLoan(loan.id);
}

// ───────────── documents ─────────────

export async function addDocument(profile: Profile, loanId: string, file: File) {
  const loan = await loadForUser(profile, loanId);
  if (file.size > 5 * 1024 * 1024) throw new HttpError(400, "Max file size is 5 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const pinned = await pinFile(file, { loan: loan.ref, kind: "supporting" });
  const { data, error } = await db()
    .from("documents")
    .insert({
      loan_id: loan.id,
      owner_id: profile.id,
      kind: "supporting",
      name: file.name,
      cid: pinned.cid,
      sha256,
      size: file.size,
      mime: file.type || null,
    })
    .select()
    .single();
  if (error) throw error;
  await appendEvent(
    loan.id,
    "document_stored",
    { cid: pinned.cid, sha256, name: file.name },
    { id: profile.id, role: profile.role },
  );
  background(loan.id);
  return data;
}

// ───────────── invalid-condition demos ─────────────

export const INVALID_DEMOS = {
  repay_too_much: "Repay more than the outstanding amount",
  repay_zero: "Repay ₹0",
  disburse_by_other: "Disburse as a different lender",
  approve_as_borrower: "Approve using the borrower's identity",
  reapply_as_lender: "Apply for a loan using a lender identity",
} as const;
export type InvalidDemo = keyof typeof INVALID_DEMOS;

/** Sends a deliberately invalid call to the contract (dry run) and records the on-chain revert reason. */
export async function tryInvalid(profile: Profile, loanId: string, demo: InvalidDemo) {
  let loan = await loadForUser(profile, loanId);
  loan = await chainReady(loan);
  const id = BigInt(loan.chain_loan_id!);
  const outstanding = Number(loan.total_due ?? loan.amount) - Number(loan.repaid);
  const calls: Record<InvalidDemo, [string, readonly unknown[]]> = {
    repay_too_much: ["repay", [id, BigInt(outstanding + 1), DRY_RUN_HASH]],
    repay_zero: ["repay", [id, 0n, DRY_RUN_HASH]],
    disburse_by_other: ["disburse", [id, keccak256(toHex("someone-else")) as Hex, DRY_RUN_HASH]],
    approve_as_borrower: ["approveLoan", [id, partyId(loan.borrower_id), 1200, DRY_RUN_HASH]],
    reapply_as_lender: [
      "applyLoan",
      [partyId(loan.lender_id ?? profile.id), BigInt(loan.amount), loan.tenure_months, DRY_RUN_HASH],
    ],
  };
  const [fn, args] = calls[demo];
  try {
    await simulate(fn as never, args);
    await logCall({
      loan_id: loan.id,
      actor_id: profile.id,
      action: fn,
      args: { demo },
      status: "success",
      error: "Dry run passed (condition was valid in the current state)",
    });
    return {
      reverted: false,
      message: "The contract accepted this in the loan's current state, so nothing was blocked.",
    };
  } catch (e) {
    if (!(e instanceof ContractRevert)) throw e;
    await logCall({
      loan_id: loan.id,
      actor_id: profile.id,
      action: fn,
      args: { demo },
      status: "reverted",
      error: `${e.errorName}: ${e.message}`,
    });
    return { reverted: true, errorName: e.errorName, message: e.message };
  }
}

const escape = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
