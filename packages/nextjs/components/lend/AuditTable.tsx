"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, Empty, StatusBadge, inr } from "./ui";
import { api } from "@/lib/api";
import type { LedgerVerification, LoanStatus } from "@/types/app";
import { CheckCircle2, Loader2, ShieldCheck, XCircle } from "lucide-react";

type Row = { id: string; ref: string; status: LoanStatus; amount: number; borrower: string };

export default function AuditTable({ loans }: { loans: Row[] }) {
  const [results, setResults] = useState<Record<string, LedgerVerification | "busy" | string>>({});
  const [running, setRunning] = useState(false);

  async function verifyOne(id: string) {
    setResults(r => ({ ...r, [id]: "busy" }));
    try {
      const v = await api.loans.verify(id);
      setResults(r => ({ ...r, [id]: v }));
    } catch (e) {
      setResults(r => ({ ...r, [id]: e instanceof Error ? e.message : String(e) }));
    }
  }

  async function verifyAll() {
    setRunning(true);
    for (const l of loans) await verifyOne(l.id);
    setRunning(false);
  }

  const done = Object.values(results).filter(r => typeof r === "object") as LedgerVerification[];
  const bad = done.filter(r => !r.ok).length;

  return (
    <Card
      title="Loan ledgers"
      subtitle={
        done.length ? `${done.length} verified · ${bad} with problems` : "Run a full verification to check every loan."
      }
      action={
        <button className="btn-main" onClick={verifyAll} disabled={running || !loans.length}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Verify all
        </button>
      }
    >
      {!loans.length ? (
        <Empty>No loans to audit yet.</Empty>
      ) : (
        <ul className="divide-y divide-mist/70">
          {loans.map(l => {
            const r = results[l.id];
            return (
              <li key={l.id} className="flex flex-wrap items-center gap-3 py-3">
                <Link href={`/loans/${l.id}`} className="w-24 font-mono text-xs font-bold text-ocean hover:underline">
                  {l.ref}
                </Link>
                <span className="min-w-32 flex-1 text-sm font-semibold text-ink">{l.borrower}</span>
                <span className="w-24 text-sm text-ink/70">{inr(l.amount)}</span>
                <StatusBadge status={l.status} />
                <span className="w-56 text-right text-sm">
                  {r === "busy" ? (
                    <Loader2 className="ml-auto size-4 animate-spin text-ink/40" />
                  ) : typeof r === "string" ? (
                    <span className="text-red-600">{r}</span>
                  ) : r ? (
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold ${r.ok ? "text-emerald-600" : "text-red-600"}`}
                    >
                      {r.ok ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                      {r.ok
                        ? `Intact · ${r.checks.length} events`
                        : `Tampered · ${r.checks.filter(c => !c.ok).length} bad`}
                    </span>
                  ) : (
                    <button className="text-xs font-bold text-ocean hover:underline" onClick={() => verifyOne(l.id)}>
                      Verify
                    </button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink/45">
        To demonstrate tamper detection, open a loan and use “Simulate tampering” on any timeline event, then verify
        again.
      </p>
    </Card>
  );
}
