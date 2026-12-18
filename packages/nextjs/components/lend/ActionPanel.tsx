"use client";

import { useEffect, useState } from "react";
import type { LoanBundle } from "./LoanDetail";
import { Card, ErrorNote, inr } from "./ui";
import { api } from "@/lib/api";
import type { Role } from "@/types/app";
import { BadgeCheck, Banknote, CheckCircle2, Circle, Coins, Gavel, Hourglass, Loader2, XCircle } from "lucide-react";
import { notification } from "~~/utils/scaffold-eth";

export default function ActionPanel({
  bundle,
  role,
  userId,
  onDone,
}: {
  bundle: LoanBundle;
  role: Role;
  userId: string;
  onDone: () => void;
}) {
  const { loan } = bundle;
  if (role === "lender" && loan.status === "assessed") return <DecisionForm bundle={bundle} onDone={onDone} />;
  if (role === "lender" && loan.status === "approved" && loan.lender_id === userId)
    return <DisburseCard bundle={bundle} onDone={onDone} />;
  if (role === "borrower" && loan.status === "disbursed") return <RepayCard bundle={bundle} onDone={onDone} />;
  return <StatusCard bundle={bundle} role={role} />;
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (ok) notification.success(ok);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

function DecisionForm({ bundle, onDone }: { bundle: LoanBundle; onDone: () => void }) {
  const { loan } = bundle;
  const [rate, setRate] = useState(((loan.risk?.suggested_rate_bps ?? 1200) / 100).toString());
  const [reason, setReason] = useState("");
  const { busy, error, run } = useBusy();
  const decide = (decision: "approve" | "reject") =>
    run(
      () => api.loans.decide(loan.id, { decision, reason, rate_bps: Math.round(Number(rate) * 100) }),
      decision === "approve" ? "Approved — agreement generated and pinned to IPFS" : "Application rejected",
    ).then(ok => {
      if (ok) onDone();
    });

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Gavel className="size-4 text-ocean" /> Lender decision
        </span>
      }
      subtitle="Your decision is checked by the smart contract, then recorded on-chain with your reason."
    >
      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-navy">Rate (% p.a.)</span>
          <input
            className="field"
            type="number"
            step="0.25"
            min={0}
            max={36}
            value={rate}
            onChange={e => setRate(e.target.value)}
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-navy">Reason</span>
          <input
            className="field"
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder={
              loan.risk?.category === "High"
                ? "e.g. High risk: repayment history too weak"
                : "e.g. Stable income, low DTI"
            }
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-ink/45">
        Suggested from AI risk ({loan.risk?.category}): {((loan.risk?.suggested_rate_bps ?? 0) / 100).toFixed(1)}% p.a.
      </p>
      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      <div className="mt-5 grid grid-cols-2 gap-3">
        <button className="btn-main" disabled={busy || reason.trim().length < 3} onClick={() => decide("approve")}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />} Approve
        </button>
        <button
          className="btn-line !border-red-200 !text-red-600 hover:!bg-red-50"
          disabled={busy || reason.trim().length < 3}
          onClick={() => decide("reject")}
        >
          <XCircle className="size-4" /> Reject
        </button>
      </div>
      {busy && (
        <p className="mt-3 text-center text-xs text-ink/45">
          Waiting for earlier events to confirm on Sepolia, then generating the agreement…
        </p>
      )}
    </Card>
  );
}

function useBalance() {
  const [balance, setBalance] = useState<number | null>(null);
  const refresh = () =>
    api.wallet
      .get()
      .then(w => setBalance(w.balance))
      .catch(() => setBalance(null));
  useEffect(() => {
    refresh();
  }, []);
  return { balance, refresh };
}

function DisburseCard({ bundle, onDone }: { bundle: LoanBundle; onDone: () => void }) {
  const { loan } = bundle;
  const { balance, refresh } = useBalance();
  const { busy, error, run } = useBusy();
  const checks = [
    { ok: true, label: "Loan approved by you" },
    { ok: !!loan.agreement_cid, label: "Agreement stored on IPFS" },
    {
      ok: balance === null ? null : balance >= loan.amount,
      label: `Lender balance ≥ ${inr(loan.amount)} (${balance === null ? "…" : inr(balance)})`,
    },
  ];
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Banknote className="size-4 text-ocean" /> Disburse funds
        </span>
      }
      subtitle="The smart contract re-checks every condition before moving demo credits."
    >
      <ul className="space-y-2">
        {checks.map(c => (
          <li key={c.label} className="flex items-center gap-2 text-sm">
            {c.ok === null ? (
              <Circle className="size-4 text-ink/30" />
            ) : c.ok ? (
              <CheckCircle2 className="size-4 text-emerald-500" />
            ) : (
              <XCircle className="size-4 text-red-500" />
            )}
            <span className="text-ink/75">{c.label}</span>
          </li>
        ))}
      </ul>
      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      <button
        className="btn-main mt-5 w-full"
        disabled={busy}
        onClick={() =>
          run(() => api.loans.disburse(loan.id), "Disbursed on-chain").then(ok => {
            if (ok) {
              onDone();
              refresh();
            }
          })
        }
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Banknote className="size-4" />} Disburse{" "}
        {inr(loan.amount)}
      </button>
    </Card>
  );
}

function RepayCard({ bundle, onDone }: { bundle: LoanBundle; onDone: () => void }) {
  const { loan } = bundle;
  const outstanding = Number(loan.total_due) - Number(loan.repaid);
  const emiAmount = Math.min(outstanding, Math.ceil(Number(loan.total_due) / loan.tenure_months));
  const [amount, setAmount] = useState(String(emiAmount));
  const { balance, refresh } = useBalance();
  const { busy, error, run } = useBusy();
  const topUp = useBusy();

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Coins className="size-4 text-ocean" /> Make a repayment
        </span>
      }
      subtitle="Demo credits only. The contract rejects zero, over-payment and payments on closed loans."
    >
      <div className="flex items-center justify-between rounded-xl bg-paper px-4 py-3 text-sm">
        <span className="text-ink/55">Your demo wallet</span>
        <span className="font-black text-ink">{balance === null ? "…" : inr(balance)}</span>
      </div>
      <div className="mt-4 flex gap-2">
        <input className="field" type="number" min={0} value={amount} onChange={e => setAmount(e.target.value)} />
        <button className="btn-line shrink-0" type="button" onClick={() => setAmount(String(emiAmount))}>
          EMI
        </button>
        <button className="btn-line shrink-0" type="button" onClick={() => setAmount(String(outstanding))}>
          Full
        </button>
      </div>
      {(error || topUp.error) && (
        <div className="mt-4">
          <ErrorNote>{error || topUp.error}</ErrorNote>
        </div>
      )}
      <button
        className="btn-main mt-4 w-full"
        disabled={busy}
        onClick={() =>
          run(() => api.loans.repay(loan.id, Number(amount)), "Repayment recorded").then(ok => {
            if (ok) {
              onDone();
              refresh();
            }
          })
        }
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <BadgeCheck className="size-4" />} Pay{" "}
        {inr(Number(amount))}
      </button>
      <button
        className="mt-2 w-full text-xs font-bold text-ocean hover:underline disabled:opacity-50"
        disabled={topUp.busy}
        onClick={() =>
          topUp
            .run(() => api.wallet.topUp(), "Added ₹10,000 demo credits")
            .then(ok => {
              if (ok) refresh();
            })
        }
      >
        {topUp.busy ? "Minting demo credits on-chain…" : "Need more? Get ₹10,000 demo credits"}
      </button>
    </Card>
  );
}

function StatusCard({ bundle, role }: { bundle: LoanBundle; role: Role }) {
  const { loan } = bundle;
  const text: Record<string, string> = {
    submitted: "Submitted — the AI assessment is running.",
    assessed:
      role === "borrower"
        ? "Your application has been scored and is waiting for a lender's decision."
        : "Waiting for a lender's decision. Sign in as a lender to review it.",
    approved:
      role === "borrower"
        ? "Approved! Waiting for the lender to disburse funds."
        : "Approved — waiting for the approving lender to disburse.",
    rejected: `Rejected. Reason: ${loan.decision_reason ?? "—"}`,
    disbursed: role === "borrower" ? "Funds disbursed." : "Disbursed — the borrower is repaying.",
    closed: "Fully repaid and closed on-chain. 🎉",
  };
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef0ff] text-ocean">
          {loan.status === "closed" ? <BadgeCheck className="size-5" /> : <Hourglass className="size-5" />}
        </span>
        <p className="pt-2 text-sm font-semibold text-ink/75">{text[loan.status]}</p>
      </div>
    </Card>
  );
}
