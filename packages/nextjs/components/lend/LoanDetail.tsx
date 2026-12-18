"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ActionPanel from "./ActionPanel";
import ContractConsole from "./ContractConsole";
import Documents from "./Documents";
import Timeline from "./Timeline";
import { Card, ErrorNote, FactorBars, RiskBadge, ScoreGauge, StatusBadge, dateTime, inr, shortHash } from "./ui";
import CreditReport from "@/components/app/CreditReport";
import EmiCard from "@/components/app/EmiCard";
import { PanelSkeleton } from "@/components/app/Loaders";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { api } from "@/lib/api";
import { instalments, tenureLabel } from "@/lib/tenure";
import type { ContractCall, DocumentRow, Installment, LedgerEvent, Loan, Payment, Role } from "@/types/app";
import { ArrowLeft, BrainCircuit, Check, ChevronDown } from "lucide-react";

export type LoanBundle = {
  loan: Loan;
  events: LedgerEvent[];
  documents: DocumentRow[];
  calls: ContractCall[];
  payments?: Payment[];
  schedule?: Installment[];
};

const STAGES = [
  { key: "applied", label: "Applied" },
  { key: "risk_assessed", label: "AI assessed" },
  { key: "decision", label: "Decision" },
  { key: "agreement_stored", label: "Agreement on IPFS" },
  { key: "disbursed", label: "Disbursed" },
  { key: "closed", label: "Repaid" },
];

export default function LoanDetail({
  id,
  role,
  userId,
  initial,
}: {
  id: string;
  role: Role;
  userId: string;
  initial?: LoanBundle;
}) {
  const [data, setData] = useState<LoanBundle | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const syncing = useRef(false);

  const load = useCallback(async () => {
    try {
      setData(await api.loans.get(id));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(load);

  // While events are still being anchored, nudge the sync and poll.
  const pending = data?.events.some(e => e.onchain_status === "pending" || e.onchain_status === "sending");
  useEffect(() => {
    if (!pending) return;
    if (!syncing.current) {
      syncing.current = true;
      api.loans
        .sync(id)
        .catch(() => undefined)
        .finally(() => {
          syncing.current = false;
          load();
        });
    }
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [pending, id, load]);

  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <PanelSkeleton rows={5} />;

  const { loan, events } = data;
  const kinds = new Set(events.map(e => e.kind));
  const reached = (k: string) =>
    k === "decision"
      ? kinds.has("approved") || kinds.has("rejected")
      : k === "closed"
        ? loan.status === "closed"
        : kinds.has(k as never);
  const outstanding = Number(loan.total_due ?? 0) - Number(loan.repaid);

  return (
    <div className="space-y-6">
      <div className="animate-fade-up">
        <Link
          href="/loans"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink/50 hover:text-navy"
        >
          <ArrowLeft className="size-4" /> Loans
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-sm font-bold text-ocean">{loan.ref}</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight text-ink">{inr(loan.amount)}</h1>
            <p className="mt-1 text-sm text-ink/55">
              {loan.product?.name} · {tenureLabel(loan)} · {loan.borrower?.full_name || loan.borrower?.email}
              {loan.purpose ? ` · ${loan.purpose}` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <RiskBadge category={loan.risk?.category} />
            <StatusBadge status={loan.status} />
          </div>
        </div>
      </div>

      {/* lifecycle */}
      <div className="panel overflow-x-auto p-4">
        <ol className="flex min-w-[640px] items-center">
          {STAGES.map((s, i) => {
            const done = reached(s.key);
            const label = s.key === "decision" && loan.status === "rejected" ? "Rejected" : s.label;
            return (
              <li key={s.key} className="flex flex-1 items-center">
                <div className="flex items-center gap-2">
                  <span
                    className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      done
                        ? loan.status === "rejected" && s.key === "decision"
                          ? "bg-red-500 text-white"
                          : "bg-gradient-to-br from-ocean to-steel text-white"
                        : "bg-paper text-ink/35 ring-1 ring-mist"
                    }`}
                  >
                    {done ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  <span className={`whitespace-nowrap text-xs font-bold ${done ? "text-ink" : "text-ink/40"}`}>
                    {label}
                  </span>
                </div>
                {i < STAGES.length - 1 && (
                  <span
                    className={`mx-3 h-0.5 flex-1 rounded ${reached(STAGES[i + 1].key) ? "bg-ocean/50" : "bg-mist"}`}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr]">
        <div className="space-y-6">
          <ActionPanel bundle={data} role={role} userId={userId} onDone={load} />

          {role === "borrower" && data.schedule && data.schedule.length > 0 && (
            <EmiCard loan={loan} schedule={data.schedule} canPay={loan.status === "disbursed"} onPaid={load} />
          )}

          {role !== "borrower" && (
            <Card title="Applicant history" subtitle="Repayment record on TrustLend — used by the AI model">
              <CreditReport userId={loan.borrower_id} compact />
            </Card>
          )}

          {loan.total_due !== null && loan.status !== "rejected" && (
            <Card
              title="Repayment"
              subtitle={`${(Number(loan.rate_bps) / 100).toFixed(2)}% p.a. simple interest · enforced by the smart contract`}
            >
              <div className="grid grid-cols-3 gap-3 text-center">
                <Mini k="Total due" v={inr(loan.total_due)} />
                <Mini k="Repaid" v={inr(loan.repaid)} />
                <Mini k="Outstanding" v={inr(outstanding)} />
              </div>
              <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-paper">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-ocean to-steel transition-all"
                  style={{ width: `${Math.min(100, (Number(loan.repaid) / Number(loan.total_due)) * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-ink/50">
                {instalments(loan) === 1
                  ? `One repayment of ${inr(Number(loan.total_due))}`
                  : `EMI ${inr(Number(loan.total_due) / instalments(loan))} × ${instalments(loan)} months`}
                {loan.decision_reason ? ` · Lender note: “${loan.decision_reason}”` : ""}
              </p>
            </Card>
          )}

          {loan.risk && <RiskCard loan={loan} />}
          <Documents bundle={data} role={role} onDone={load} />
        </div>

        <div className="space-y-6">
          <Timeline bundle={data} role={role} onChange={load} />
          {/* Rule-violation tests are for auditors and admins; customers and lenders never see them. */}
          {(role === "auditor" || role === "admin") && <ContractConsole bundle={data} onDone={load} />}
        </div>
      </div>
    </div>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-paper p-3">
      <p className="text-[11px] font-bold uppercase tracking-wider text-ink/40">{k}</p>
      <p className="mt-1 font-black text-ink">{v}</p>
    </div>
  );
}

function RiskCard({ loan }: { loan: Loan }) {
  const r = loan.risk!;
  const [open, setOpen] = useState(false);
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <BrainCircuit className="size-4 text-ocean" /> AI credit-risk assessment
        </span>
      }
      subtitle={`Logistic-regression model v${r.model_version} · probability of default ${(r.pd * 100).toFixed(1)}%`}
    >
      <div className="grid items-center gap-6 sm:grid-cols-[200px_1fr]">
        <ScoreGauge score={r.score} category={r.category} />
        <div>
          <p className="text-sm leading-relaxed text-ink/75">{r.explanation}</p>
          <p className="mt-2 text-[11px] text-ink/40">
            {r.explanation_source === "template"
              ? "Generated from the model's factor values"
              : `Worded by ${r.explanation_source === "groq" ? "GPT-OSS (Groq)" : "Gemini"} from the model's factor values — score unchanged`}{" "}
            · model hash <span className="font-mono">{shortHash(r.model_hash)}</span>
          </p>
        </div>
      </div>
      <p className="mb-3 mt-6 text-xs font-bold uppercase tracking-wider text-ink/40">
        What drove the score <span className="normal-case text-ink/35">(red raises risk · green lowers it)</span>
      </p>
      <FactorBars factors={r.factors} />
      <button onClick={() => setOpen(o => !o)} className="mt-4 flex items-center gap-1 text-xs font-bold text-ocean">
        <ChevronDown className={`size-3.5 transition ${open ? "rotate-180" : ""}`} /> Inputs used by the model
      </button>
      {open && (
        <pre className="mt-2 overflow-x-auto rounded-xl bg-black/40 ring-1 ring-mist p-4 text-[11px] leading-relaxed text-ocean/80">
          {JSON.stringify({ amount: loan.amount, tenure_months: loan.tenure_months, ...loan.applicant }, null, 2)}
        </pre>
      )}
      <p className="mt-3 text-[11px] text-ink/40">
        Demo model trained on synthetic data — not a real credit decision. Scored {dateTime(loan.created_at)}.
      </p>
    </Card>
  );
}
