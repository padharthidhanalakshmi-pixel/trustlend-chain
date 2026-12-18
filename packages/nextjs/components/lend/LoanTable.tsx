import Link from "next/link";
import { Empty, RiskBadge, StatusBadge, inr } from "./ui";
import { tenureLabel } from "@/lib/tenure";
import type { Loan, Role } from "@/types/app";
import { ArrowRight } from "lucide-react";

export default function LoanTable({ loans, role, empty }: { loans: Loan[]; role: Role; empty?: React.ReactNode }) {
  if (!loans.length) return <Empty>{empty ?? "No loans yet."}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-mist text-left text-xs font-bold uppercase tracking-wider text-ink/40">
            <th className="px-5 py-3 sm:px-6">Loan</th>
            {role !== "borrower" && <th className="px-3 py-3">Borrower</th>}
            <th className="px-3 py-3">Amount</th>
            <th className="px-3 py-3">AI risk</th>
            <th className="px-3 py-3">Status</th>
            <th className="px-3 py-3">Repaid</th>
            <th className="px-5 py-3 sm:px-6" />
          </tr>
        </thead>
        <tbody>
          {loans.map(l => {
            const progress = l.total_due ? Math.min(100, (Number(l.repaid) / Number(l.total_due)) * 100) : 0;
            return (
              <tr key={l.id} className="group border-b border-mist/60 last:border-0 hover:bg-ocean/5">
                <td className="px-5 py-3.5 sm:px-6">
                  <Link href={`/loans/${l.id}`} className="font-mono text-xs font-bold text-ocean hover:underline">
                    {l.ref}
                  </Link>
                  <p className="text-xs text-ink/45">
                    {l.product?.name ?? "Loan"} · {tenureLabel(l)}
                  </p>
                </td>
                {role !== "borrower" && (
                  <td className="px-3 py-3.5 font-semibold text-ink">
                    {l.borrower?.full_name || l.borrower?.email?.split("@")[0] || "—"}
                  </td>
                )}
                <td className="px-3 py-3.5 font-bold text-ink">{inr(l.amount)}</td>
                <td className="px-3 py-3.5">
                  <div className="flex items-center gap-2">
                    <RiskBadge category={l.risk?.category} />
                    {l.risk && <span className="font-mono text-xs text-ink/45">{l.risk.score}</span>}
                  </div>
                </td>
                <td className="px-3 py-3.5">
                  <StatusBadge status={l.status} />
                </td>
                <td className="px-3 py-3.5">
                  {l.total_due ? (
                    <div className="w-24">
                      <div className="h-1.5 overflow-hidden rounded-full bg-paper">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-ocean to-steel"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-ink/45">{Math.round(progress)}%</p>
                    </div>
                  ) : (
                    <span className="text-xs text-ink/35">—</span>
                  )}
                </td>
                <td className="px-5 py-3.5 text-right sm:px-6">
                  <Link
                    href={`/loans/${l.id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-ocean opacity-60 transition group-hover:opacity-100"
                  >
                    Open <ArrowRight className="size-3.5" />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
