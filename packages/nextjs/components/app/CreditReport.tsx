"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PanelSkeleton } from "./Loaders";
import { ErrorNote, StatusBadge, inr } from "@/components/lend/ui";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { type CreditReport as Report, customer } from "@/lib/api";
import { CheckCircle2, CircleAlert, Clock3 } from "lucide-react";

const band = (s: number | null | undefined) =>
  !s
    ? { label: "Not rated", color: "text-ink/50" }
    : s >= 750
      ? { label: "Excellent", color: "text-emerald-600" }
      : s >= 650
        ? { label: "Good", color: "text-sky-600" }
        : s >= 550
          ? { label: "Fair", color: "text-amber-600" }
          : { label: "Needs work", color: "text-red-600" };

/** Full repayment history. `userId` lets a lender/admin look at an applicant; `compact` is the in-loan summary. */
export default function CreditReport({ userId, compact }: { userId?: string; compact?: boolean }) {
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      customer
        .credit(userId)
        .then(setR)
        .catch(e => setError(e instanceof Error ? e.message : String(e))),
    [userId],
  );
  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(load, 30_000);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!r) return <PanelSkeleton rows={3} />;

  const score = r.profile?.credit_score;
  const b = band(score);
  const ontime = r.on_time_ratio === null ? null : Math.round(r.on_time_ratio * 100);

  const stats = (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Stat k="Loans taken" v={String(r.loans_total - r.loans_rejected)} />
      <Stat
        k="On-time EMIs"
        v={ontime === null ? "No EMIs yet" : `${ontime}%`}
        tone={ontime === null ? undefined : ontime >= 90 ? "good" : ontime >= 70 ? "warn" : "bad"}
      />
      <Stat k="Total repaid" v={inr(r.repaid_total)} />
      <Stat k="Outstanding" v={inr(r.outstanding)} />
    </div>
  );

  if (compact)
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink/40">TrustLend score</p>
            <p className="text-2xl font-black text-navy">
              {score ?? "—"} <span className={`text-sm font-bold ${b.color}`}>{b.label}</span>
            </p>
          </div>
          <p className="text-right text-xs text-ink/45">
            Customer since
            <br />
            <b className="text-navy">
              {r.profile
                ? new Date(r.profile.created_at).toLocaleDateString("en-IN", { month: "short", year: "numeric" })
                : "—"}
            </b>
          </p>
        </div>
        {stats}
        <p className="text-xs text-ink/50">
          {r.installments_due} EMIs fallen due · {r.installments_on_time} on time · {r.installments_missed} late or
          missed · {r.loans_closed} loans fully repaid · {r.loans_rejected} rejected
        </p>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="panel p-6 text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-ink/40">TrustLend score</p>
          <ScoreRing score={score ?? 300} />
          <p className={`-mt-2 text-lg font-black ${b.color}`}>{b.label}</p>
          <p className="mt-1 text-xs text-ink/45">
            300 – 900 · set by the AI model from your profile and repayment history
          </p>
          <p className="mt-4 text-sm text-ink/60">
            Credit limit <b className="text-navy">{inr(r.profile?.credit_limit)}</b>
          </p>
        </div>
        <div className="panel space-y-5 p-6">
          <p className="text-sm font-extrabold text-navy">Repayment behaviour</p>
          {stats}
          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold text-ink/50">
              <span>On-time payments</span>
              <span>{ontime === null ? "—" : `${r.installments_on_time} of ${r.installments_due}`}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-paper">
              <div className="h-full rounded-full bg-emerald-500" style={{ width: `${ontime ?? 0}%` }} />
            </div>
          </div>
          <ul className="space-y-1.5 text-sm text-ink/65">
            <Tip ok={(ontime ?? 100) >= 90}>
              Pay every EMI by its due date — it&apos;s the biggest factor in your score.
            </Tip>
            <Tip ok={r.outstanding === 0 || r.loans_closed > 0}>Closing loans fully builds your history.</Tip>
            <Tip ok={r.installments_missed === 0}>No late or missed EMIs on TrustLend.</Tip>
          </ul>
        </div>
      </div>

      <div className="panel p-6">
        <p className="text-sm font-extrabold text-navy">Loan history</p>
        {r.loans.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/45">No loans yet.</p>
        ) : (
          <div className="mt-3 space-y-3">
            {r.loans.map(l => {
              const paid = l.schedule.filter(i => i.status === "paid").length;
              return (
                <Link
                  key={l.id}
                  href={`/loans/${l.id}`}
                  className="block rounded-2xl p-4 ring-1 ring-mist transition hover:bg-paper"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-navy">
                        {inr(l.amount)} · {l.product?.name ?? "Loan"}
                      </p>
                      <p className="text-xs text-ink/45">
                        {l.ref} · applied {new Date(l.created_at).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                      </p>
                    </div>
                    <StatusBadge status={l.status} />
                  </div>
                  {l.schedule.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {l.schedule.map(i => (
                        <span
                          key={i.n}
                          title={`EMI ${i.n} · ${i.status}${i.late ? " (late)" : ""}`}
                          className={`h-2 w-5 rounded-full ${
                            i.status === "paid"
                              ? i.late
                                ? "bg-amber-400"
                                : "bg-emerald-500"
                              : i.status === "overdue"
                                ? "bg-red-500"
                                : "bg-mist"
                          }`}
                        />
                      ))}
                      <span className="ml-2 text-xs text-ink/45">
                        {paid}/{l.schedule.length} EMIs paid
                      </span>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const t = Math.min(1, Math.max(0, (score - 300) / 600));
  const c = 2 * Math.PI * 54;
  return (
    <svg viewBox="0 0 140 140" className="mx-auto my-2 size-44">
      <circle cx="70" cy="70" r="54" fill="none" stroke="rgb(244,234,219,0.1)" strokeWidth="12" />
      <circle
        cx="70"
        cy="70"
        r="54"
        fill="none"
        stroke="url(#sg)"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${c * t} ${c}`}
        transform="rotate(-90 70 70)"
      />
      <defs>
        <linearGradient id="sg" x1="0" x2="1">
          <stop offset="0" stopColor="#f2a65a" />
          <stop offset="1" stopColor="#9cc5a1" />
        </linearGradient>
      </defs>
      <text x="70" y="78" textAnchor="middle" className="fill-[#f4eadb] text-[30px] font-black">
        {score}
      </text>
    </svg>
  );
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: "good" | "warn" | "bad" }) {
  const color =
    tone === "good"
      ? "text-emerald-600"
      : tone === "warn"
        ? "text-amber-600"
        : tone === "bad"
          ? "text-red-600"
          : "text-navy";
  return (
    <div className="rounded-2xl bg-paper p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink/40">{k}</p>
      <p className={`mt-1 text-sm font-black ${color}`}>{v}</p>
    </div>
  );
}

function Tip({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      {ok ? (
        <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
      ) : (
        <CircleAlert className="size-4 shrink-0 text-amber-500" />
      )}
      <span>{children}</span>
    </li>
  );
}

export function KycPendingNote() {
  return (
    <p className="flex items-center gap-2 text-sm text-ink/55">
      <Clock3 className="size-4" /> Verification in review
    </p>
  );
}
