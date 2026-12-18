"use client";

import { useState } from "react";
import type { LoanBundle } from "./LoanDetail";
import { Card, dateTime } from "./ui";
import { api } from "@/lib/api";
import { explorerTxUrl } from "@/lib/utils";
import { CheckCircle2, ExternalLink, FileCode2, Loader2, Play, XCircle } from "lucide-react";

const DEMOS: { key: string; label: string; when: (s: string) => boolean }[] = [
  { key: "repay_too_much", label: "Repay more than outstanding", when: s => s === "disbursed" },
  { key: "repay_zero", label: "Repay ₹0", when: s => s === "disbursed" },
  { key: "disburse_by_other", label: "Disburse as another lender", when: s => s === "approved" || s === "assessed" },
  { key: "approve_as_borrower", label: "Approve with borrower identity", when: s => s === "assessed" },
  { key: "reapply_as_lender", label: "Apply using a lender identity", when: () => true },
];

export default function ContractConsole({ bundle, onDone }: { bundle: LoanBundle; onDone: () => void }) {
  const { loan, calls } = bundle;
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<{ reverted: boolean; message: string; errorName?: string } | null>(null);
  const available = DEMOS.filter(d => d.when(loan.status));

  async function run(key: string) {
    setBusy(key);
    setLast(null);
    try {
      setLast(await api.loans.invalid(loan.id, key));
      onDone();
    } catch (e) {
      setLast({ reverted: true, message: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <FileCode2 className="size-4 text-ocean" /> Smart-contract console
        </span>
      }
      subtitle="Every call to LoanManager.sol: successful transactions and calls the contract refused."
    >
      {loan.chain_loan_id !== null && available.length > 0 && (
        <>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-ink/40">Try an invalid action</p>
          <div className="flex flex-wrap gap-2">
            {available.map(d => (
              <button
                key={d.key}
                className="btn-line !px-3 !py-1.5 text-xs"
                onClick={() => run(d.key)}
                disabled={!!busy}
              >
                {busy === d.key ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}{" "}
                {d.label}
              </button>
            ))}
          </div>
          {last && (
            <p
              className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm ring-1 ${last.reverted ? "bg-red-50 text-red-700 ring-red-100" : "bg-amber-50 text-amber-800 ring-amber-100"}`}
            >
              {last.reverted ? <b>Reverted{last.errorName ? ` (${last.errorName})` : ""}: </b> : null}
              {last.message}
            </p>
          )}
        </>
      )}

      <ul className="mt-4 max-h-80 space-y-2 overflow-y-auto pr-1">
        {calls.length === 0 && <li className="text-sm text-ink/45">No contract calls yet.</li>}
        {calls.map(c => {
          const tx = c.tx_hash ? explorerTxUrl(c.tx_hash) : null;
          const ok = c.status === "success";
          return (
            <li key={c.id} className="flex items-start gap-2.5 rounded-xl bg-paper px-3 py-2">
              {ok ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />
              ) : (
                <XCircle className="mt-0.5 size-4 shrink-0 text-red-500" />
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-mono font-bold text-ink">
                  {c.action}()
                  <span className={`ml-2 font-sans font-bold ${ok ? "text-emerald-600" : "text-red-600"}`}>
                    {ok ? "success" : "reverted"}
                  </span>
                </p>
                {c.error && <p className="mt-0.5 text-ink/60">{c.error}</p>}
                <p className="mt-0.5 text-ink/40">
                  {dateTime(c.created_at)}
                  {tx && (
                    <a
                      href={tx}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-2 inline-flex items-center gap-0.5 text-ocean hover:underline"
                    >
                      view tx <ExternalLink className="size-3" />
                    </a>
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
