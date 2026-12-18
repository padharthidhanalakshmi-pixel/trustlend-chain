"use client";

import { useState } from "react";
import type { LoanBundle } from "./LoanDetail";
import { Card, ErrorNote, dateTime, shortHash } from "./ui";
import { api } from "@/lib/api";
import { tenureLabel } from "@/lib/tenure";
import { explorerTxUrl } from "@/lib/utils";
import type { LedgerKind, LedgerVerification, Role } from "@/types/app";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

const LABEL: Record<LedgerKind, string> = {
  applied: "Application submitted",
  risk_assessed: "AI risk result recorded",
  approved: "Loan approved",
  rejected: "Loan rejected",
  agreement_stored: "Agreement stored on IPFS",
  disbursed: "Funds disbursed",
  repaid: "Repayment",
  document_stored: "Supporting document stored",
};

function summary(kind: LedgerKind, p: Record<string, unknown>) {
  const n = (v: unknown) => `₹${Number(v).toLocaleString("en-IN")}`;
  switch (kind) {
    case "applied":
      return `${n(p.amount)} for ${tenureLabel({ tenure_months: Number(p.tenure_months), tenure_days: p.tenure_days as number | null })}`;
    case "risk_assessed":
      return `${p.category} risk · score ${p.score} · PD ${(Number(p.pd) * 100).toFixed(1)}%`;
    case "approved":
      return `${(Number(p.rate_bps) / 100).toFixed(2)}% p.a. · total ${n(p.total_due)} · “${p.reason}”`;
    case "rejected":
      return `“${p.reason}”`;
    case "agreement_stored":
    case "document_stored":
      return `${p.name} · CID ${String(p.cid).slice(0, 14)}…`;
    case "disbursed":
      return `${n(p.amount)} moved to borrower`;
    case "repaid":
      return `${n(p.amount)} · outstanding ${n(p.outstanding)}`;
  }
}

export default function Timeline({ bundle, role, onChange }: { bundle: LoanBundle; role: Role; onChange: () => void }) {
  const { events } = bundle;
  const [result, setResult] = useState<LedgerVerification | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canTamper = role === "auditor" || role === "admin";

  async function verify() {
    setBusy("verify");
    setError(null);
    try {
      setResult(await api.loans.verify(bundle.loan.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function tamper(eventId: number, action: "tamper" | "restore") {
    setBusy(`${action}-${eventId}`);
    setError(null);
    try {
      await api.ledger.tamper(eventId, action);
      onChange();
      setResult(await api.loans.verify(bundle.loan.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const check = (seq: number) => result?.checks.find(c => c.seq === seq);

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Link2 className="size-4 text-ocean" /> Tamper-evident timeline
        </span>
      }
      subtitle="Each event's hash covers its content and the previous hash, and is stored in the smart contract."
      action={
        <button className="btn-main !py-2 text-xs" onClick={verify} disabled={busy === "verify"}>
          {busy === "verify" ? <Loader2 className="size-3.5 animate-spin" /> : <ShieldCheck className="size-3.5" />}{" "}
          Verify integrity
        </button>
      }
    >
      {result && (
        <div
          className={`mb-4 flex items-start gap-3 rounded-2xl p-4 ring-1 ${result.ok ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"}`}
        >
          {result.ok ? (
            <ShieldCheck className="mt-0.5 size-5 text-emerald-600" />
          ) : (
            <ShieldAlert className="mt-0.5 size-5 text-red-600" />
          )}
          <div className="text-sm">
            <p className={`font-extrabold ${result.ok ? "text-emerald-800" : "text-red-800"}`}>
              {result.ok ? "All records verified — nothing has been altered." : "Tampering detected!"}
            </p>
            <p className={result.ok ? "text-emerald-700" : "text-red-700"}>
              {result.checks.filter(c => c.ok).length}/{result.checks.length} events intact · on-chain hashes:{" "}
              {result.onchain.count}
              {result.onchain.headMatch !== null && (
                <> · ledger head {result.onchain.headMatch ? "matches" : "does NOT match"} the contract</>
              )}
            </p>
          </div>
        </div>
      )}
      {error && (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <ol className="relative space-y-1">
        {events.map((e, i) => {
          const c = check(e.seq);
          const tx = e.tx_hash ? explorerTxUrl(e.tx_hash) : null;
          return (
            <li key={e.id} className="relative flex gap-4 pb-5">
              {i < events.length - 1 && <span className="absolute left-[15px] top-8 h-full w-px bg-mist" />}
              <span
                className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-black ${
                  c && !c.ok ? "bg-red-500 text-white" : "bg-gradient-to-br from-ocean to-steel text-white"
                }`}
              >
                {c ? c.ok ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" /> : e.seq}
              </span>
              <div
                className={`min-w-0 flex-1 rounded-2xl p-3 ring-1 ${c && !c.ok ? "bg-red-50/60 ring-red-200" : "bg-surface ring-mist"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-extrabold text-ink">{LABEL[e.kind]}</p>
                  <OnchainBadge status={e.onchain_status} />
                </div>
                <p className="mt-0.5 text-sm text-ink/65">{summary(e.kind, e.payload)}</p>
                <p className="mt-1 text-[11px] text-ink/40">
                  {dateTime(e.created_at)} · by {e.actor_role}
                </p>
                <div className="mt-2 grid gap-0.5 font-mono text-[10.5px] text-ink/45">
                  <span>hash {shortHash(e.hash, 10)}</span>
                  <span>prev {shortHash(e.prev_hash, 10)}</span>
                  {tx && (
                    <a
                      href={tx}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-ocean hover:underline"
                    >
                      tx {shortHash(e.tx_hash, 8)} <ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
                {c && !c.ok && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold text-red-700">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {!c.hashValid
                      ? "Content no longer matches its hash — this record was edited."
                      : !c.linkValid
                        ? "Chain link broken — the previous record was changed."
                        : "Hash differs from the one stored in the smart contract."}
                  </p>
                )}
                {e.onchain_status === "failed" && e.onchain_error && (
                  <p className="mt-2 text-xs text-red-600">On-chain error: {e.onchain_error}</p>
                )}
                {canTamper && (
                  <div className="mt-2">
                    {e.tamper_backup ? (
                      <button
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline"
                        onClick={() => tamper(e.id, "restore")}
                        disabled={!!busy}
                      >
                        <RotateCcw className="size-3" /> Restore original
                      </button>
                    ) : (
                      <button
                        className="text-xs font-bold text-red-600/80 hover:text-red-700 hover:underline"
                        onClick={() => tamper(e.id, "tamper")}
                        disabled={!!busy}
                      >
                        Simulate tampering (edit DB row)
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function OnchainBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    confirmed: ["On-chain ✓", "bg-emerald-50 text-emerald-700"],
    pending: ["Queued", "bg-slate-100 text-slate-600"],
    sending: ["Mining…", "bg-amber-50 text-amber-700"],
    failed: ["Failed", "bg-red-50 text-red-700"],
  };
  const [label, cls] = map[status] ?? [status, ""];
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>{label}</span>;
}
