"use client";

import { useState } from "react";
import PaySheet, { type PayIntent } from "./PaySheet";
import { Card, inr } from "@/components/lend/ui";
import type { Installment, Loan } from "@/types/app";
import { CheckCircle2, Clock3, TriangleAlert } from "lucide-react";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function EmiCard({
  loan,
  schedule,
  canPay,
  walletBalance,
  onPaid,
}: {
  loan: Loan;
  schedule: Installment[];
  canPay: boolean;
  walletBalance?: number | null;
  onPaid: () => void;
}) {
  const [intent, setIntent] = useState<PayIntent | null>(null);
  if (!schedule.length) return null;
  const next = schedule.find(i => i.status !== "paid");
  const outstanding = Number(loan.total_due) - Number(loan.repaid);
  const paidCount = schedule.filter(i => i.status === "paid").length;

  return (
    <Card title="EMI schedule" subtitle={`${paidCount} of ${schedule.length} paid · ${inr(outstanding)} outstanding`}>
      {canPay && next && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-ocean to-steel p-4 text-white">
          <div>
            <p className="text-xs uppercase tracking-wider text-white/70">
              {next.status === "overdue" ? "Overdue" : `EMI ${next.n} due ${fmt(next.due)}`}
            </p>
            <p className="text-2xl font-black">{inr(next.amount - next.paid)}</p>
          </div>
          <div className="flex gap-2">
            <button
              className="rounded-xl bg-surface px-4 py-2.5 text-sm font-extrabold text-navy shadow"
              onClick={() =>
                setIntent({
                  kind: "emi",
                  loanId: loan.id,
                  amount: next.amount - next.paid,
                  title: `Pay EMI ${next.n}`,
                  subtitle: `Loan ${loan.ref}`,
                  walletBalance,
                })
              }
            >
              Pay EMI
            </button>
            <button
              className="rounded-xl bg-white/15 px-4 py-2.5 text-sm font-bold text-white ring-1 ring-white/30"
              onClick={() =>
                setIntent({
                  kind: "prepay",
                  loanId: loan.id,
                  amount: outstanding,
                  editable: true,
                  max: outstanding,
                  title: "Pay more / close loan",
                  subtitle: `Loan ${loan.ref}`,
                  walletBalance,
                })
              }
            >
              Close loan
            </button>
          </div>
        </div>
      )}
      <ul className="max-h-80 divide-y divide-mist overflow-y-auto">
        {schedule.map(i => (
          <li key={i.n} className="flex items-center gap-3 py-2.5 text-sm">
            <span className="w-14 text-xs font-bold text-ink/40">EMI {i.n}</span>
            <span className="flex-1 text-ink/70">{fmt(i.due)}</span>
            <span className="font-bold text-navy">{inr(i.amount)}</span>
            <span className="w-24 text-right">
              {i.status === "paid" ? (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-bold ${i.late ? "text-amber-600" : "text-emerald-600"}`}
                >
                  <CheckCircle2 className="size-3.5" /> {i.late ? "Paid late" : "Paid"}
                </span>
              ) : i.status === "overdue" ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-red-600">
                  <TriangleAlert className="size-3.5" /> Overdue
                </span>
              ) : i.status === "due" ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                  <Clock3 className="size-3.5" /> Due
                </span>
              ) : (
                <span className="text-xs font-semibold text-ink/40">Upcoming</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {intent && <PaySheet intent={intent} onClose={() => setIntent(null)} onPaid={onPaid} />}
    </Card>
  );
}
