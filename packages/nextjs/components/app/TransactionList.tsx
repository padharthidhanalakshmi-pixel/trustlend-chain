"use client";

import { useState } from "react";
import { Receipt } from "./PaySheet";
import { inr } from "@/components/lend/ui";
import type { Payment } from "@/types/app";
import { ArrowDownLeft, ArrowUpRight, X } from "lucide-react";

const TITLE: Record<Payment["kind"], string> = {
  emi: "EMI paid",
  prepay: "Loan prepayment",
  topup: "Money added",
  disbursal: "Loan amount received",
  payout: "Payout",
};

export default function TransactionList({ payments, compact }: { payments: Payment[]; compact?: boolean }) {
  const [open, setOpen] = useState<Payment | null>(null);
  if (!payments.length) return <p className="py-8 text-center text-sm text-ink/45">No transactions yet.</p>;

  const dayOf = (p: Payment) =>
    new Date(p.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <ul>
        {payments.map((p, idx) => {
          const d = dayOf(p);
          const header = !compact && (idx === 0 || dayOf(payments[idx - 1]) !== d) ? d : null;
          const incoming = p.direction === "in";
          return (
            <li key={p.id}>
              {header && (
                <p className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-wider text-ink/40">{header}</p>
              )}
              <button
                onClick={() => setOpen(p)}
                className="flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left transition hover:bg-paper"
              >
                <span
                  className={`grid size-10 shrink-0 place-items-center rounded-xl ${
                    incoming ? "bg-emerald-50 text-emerald-600" : "bg-ocean/10 text-ocean"
                  }`}
                >
                  {incoming ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-navy">
                    {TITLE[p.kind]}
                    {p.loan?.ref ? ` · ${p.loan.ref}` : ""}
                  </span>
                  <span className="block truncate text-xs text-ink/45">
                    {compact ? `${d} · ` : ""}
                    {p.method_detail}
                  </span>
                </span>
                <span className={`text-sm font-black ${incoming ? "text-emerald-600" : "text-navy"}`}>
                  {incoming ? "+" : "−"}
                  {inr(p.amount)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setOpen(null)}
        >
          <div
            className="w-full max-w-md animate-fade-up rounded-t-3xl bg-surface shadow-2xl sm:rounded-3xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex justify-end px-4 pt-4">
              <button
                onClick={() => setOpen(null)}
                className="rounded-lg p-1.5 text-ink/40 hover:bg-paper"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <Receipt p={open} onClose={() => setOpen(null)} />
          </div>
        </div>
      )}
    </>
  );
}
