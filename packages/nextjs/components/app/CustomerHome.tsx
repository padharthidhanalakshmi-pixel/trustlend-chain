"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { HomeSkeleton } from "./Loaders";
import PaySheet, { type PayIntent } from "./PaySheet";
import TransactionList from "./TransactionList";
import { ErrorNote, StatusBadge, inr } from "@/components/lend/ui";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { customer } from "@/lib/api";
import { tenureLabel } from "@/lib/tenure";
import type { CustomerOverview } from "@/server/overview";
import {
  ArrowDownLeft,
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  ChevronRight,
  Clock3,
  Gauge,
  HandCoins,
  History,
  Plus,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function CustomerHome({ name }: { name: string }) {
  const [data, setData] = useState<CustomerOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intent, setIntent] = useState<PayIntent | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await customer.overview());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(load);

  if (error && !data) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <HomeSkeleton />;

  if (data.kyc_status !== "verified") return <KycBanner status={data.kyc_status} name={name} />;

  const used = data.credit_limit ? Math.min(100, (data.in_use / data.credit_limit) * 100) : 0;
  const due = data.next_due;

  return (
    <div className="space-y-6">
      <div className="animate-fade-up">
        <p className="text-sm font-semibold text-ink/50">Hi {name.split(" ")[0]} 👋</p>
        <h1 className="text-3xl font-black tracking-tight text-navy">Your money, at a glance</h1>
      </div>

      {data.overdue && (
        <div className="flex items-center gap-3 rounded-2xl bg-red-50 p-4 text-sm text-red-800 ring-1 ring-red-200">
          <TriangleAlert className="size-5 shrink-0" />
          <p>
            <b>You have an overdue EMI.</b> New borrowing is paused until it is paid, and a late payment moves your
            limit one step down when the loan closes.
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        {/* credit card */}
        <div className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#3a2414,#7a3f26_55%,#e07a6a)] ring-1 ring-ocean/30 p-6 text-white shadow-[0_30px_80px_rgb(242_166_90/0.18)]">
          <div aria-hidden className="absolute -right-20 -top-20 size-64 rounded-full bg-white/15 blur-[70px]" />
          <div className="relative flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-white/60">TrustLend credit line</p>
              <p className="mt-4 text-sm text-white/70">Available to borrow</p>
              <p className="text-4xl font-black tracking-tight">{inr(data.available)}</p>
            </div>
            <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold backdrop-blur">
              <BadgeCheck className="size-3.5" /> KYC verified
            </span>
          </div>
          <div className="relative mt-6">
            <div className="h-2 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-surface" style={{ width: `${used}%` }} />
            </div>
            <div className="mt-2 flex justify-between text-xs text-white/70">
              <span>In use {inr(data.in_use)}</span>
              <span>Limit {inr(data.credit_limit)}</span>
            </div>
          </div>
          <Link
            href="/policy"
            className="relative mt-4 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs text-white/85 backdrop-blur transition hover:bg-white/20"
          >
            <TrendingUp className="size-4 shrink-0" />
            <span className="flex-1">
              Step {data.tier + 1} of {data.ladder.length}
              {data.next_limit ? ` · repay on time to unlock ${inr(data.next_limit)}` : " · top of the ladder"}
            </span>
            <ChevronRight className="size-4" />
          </Link>
          <div className="relative mt-5 flex items-end justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/55">Card holder</p>
              <p className="font-bold">{name}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] uppercase tracking-wider text-white/55">TrustLend balance</p>
              <p className="font-bold">{data.balance === null ? "—" : inr(data.balance)}</p>
            </div>
          </div>
        </div>

        {/* next due */}
        <div className="panel flex flex-col p-6">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm font-extrabold text-navy">
              <CalendarClock className="size-4 text-ocean" /> Next payment
            </p>
            {due && (
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  due.installment.status === "overdue" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                {due.installment.status === "overdue" ? "Overdue" : `Due ${day(due.installment.due)}`}
              </span>
            )}
          </div>
          {due ? (
            <>
              <p className="mt-4 text-4xl font-black text-navy">{inr(due.installment.amount - due.installment.paid)}</p>
              <p className="mt-1 text-sm text-ink/55">
                EMI {due.installment.n} · loan {due.ref} · {inr(due.outstanding)} left in total
              </p>
              <div className="mt-auto flex gap-2 pt-6">
                <button
                  className="btn-main flex-1 !py-3"
                  onClick={() =>
                    setIntent({
                      kind: "emi",
                      loanId: due.loanId,
                      amount: due.installment.amount - due.installment.paid,
                      title: `Pay EMI ${due.installment.n}`,
                      subtitle: `Loan ${due.ref}`,
                      walletBalance: data.balance,
                    })
                  }
                >
                  Pay now
                </button>
                <button
                  className="btn-line !py-3"
                  onClick={() =>
                    setIntent({
                      kind: "prepay",
                      loanId: due.loanId,
                      amount: due.outstanding,
                      editable: true,
                      max: due.outstanding,
                      title: "Pay more / close loan",
                      subtitle: `Loan ${due.ref}`,
                      walletBalance: data.balance,
                    })
                  }
                >
                  Pay more
                </button>
              </div>
            </>
          ) : (
            <div className="mt-4 flex flex-1 flex-col items-start justify-center">
              <p className="text-2xl font-black text-navy">You&apos;re all clear 🎉</p>
              <p className="mt-1 text-sm text-ink/55">No payments due. Borrow whenever you need it.</p>
            </div>
          )}
        </div>
      </div>

      {/* quick actions */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Action href="/borrow" icon={HandCoins} label="Borrow" hint={`Up to ${inr(data.available)}`} primary />
        <Action
          icon={Plus}
          label="Add money"
          hint="UPI · card · bank"
          onClick={() =>
            setIntent({
              kind: "topup",
              amount: 5_000,
              editable: true,
              max: 200_000,
              title: "Add money to TrustLend balance",
            })
          }
        />
        <Action
          href="/credit"
          icon={Gauge}
          label="Credit score"
          hint={data.credit_score ? `${data.credit_score} / 900` : "—"}
        />
        <Action href="/transactions" icon={History} label="Transactions" hint="All payments" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="panel p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-extrabold text-navy">Recent activity</p>
            <Link href="/transactions" className="text-xs font-bold text-ocean hover:underline">
              See all
            </Link>
          </div>
          <div className="mt-2">
            <TransactionList payments={data.payments} compact />
          </div>
        </div>

        <div className="panel p-6">
          <div className="flex items-center justify-between">
            <p className="text-sm font-extrabold text-navy">Your loans</p>
            <Link href="/loans" className="text-xs font-bold text-ocean hover:underline">
              See all
            </Link>
          </div>
          {data.loans.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink/45">No loans yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-mist">
              {data.loans.map(l => (
                <li key={l.id}>
                  <Link href={`/loans/${l.id}`} className="flex items-center gap-3 py-3 hover:opacity-80">
                    <span className="grid size-10 place-items-center rounded-xl bg-ocean/10 text-ocean">
                      <ArrowDownLeft className="size-4" />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-navy">{inr(l.amount)}</span>
                      <span className="block text-xs text-ink/45">
                        {l.ref} · {tenureLabel(l)}
                      </span>
                    </span>
                    <StatusBadge status={l.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <Mini
              k="On-time"
              v={data.history.on_time_ratio === null ? "—" : `${Math.round(data.history.on_time_ratio * 100)}%`}
            />
            <Mini k="Repaid" v={inr(data.history.repaid_total)} />
            <Mini k="Closed" v={String(data.history.loans_closed)} />
          </div>
        </div>
      </div>

      {intent && (
        <PaySheet
          intent={intent}
          onClose={() => setIntent(null)}
          onPaid={() => {
            load();
          }}
        />
      )}
    </div>
  );
}

function Action({
  href,
  onClick,
  icon: Icon,
  label,
  hint,
  primary,
}: {
  href?: string;
  onClick?: () => void;
  icon: typeof Plus;
  label: string;
  hint: string;
  primary?: boolean;
}) {
  const body = (
    <>
      <span
        className={`grid size-11 place-items-center rounded-2xl ${primary ? "bg-white/20 text-white" : "bg-ocean/10 text-ocean"}`}
      >
        <Icon className="size-5" />
      </span>
      <span className="mt-3 block text-sm font-extrabold">{label}</span>
      <span className={`block text-xs ${primary ? "text-white/75" : "text-ink/45"}`}>{hint}</span>
    </>
  );
  const cls = `block rounded-3xl p-4 text-left transition hover:-translate-y-0.5 ${
    primary
      ? "bg-gradient-to-br from-ocean to-steel text-white shadow-[0_12px_30px_rgb(242_166_90/0.3)]"
      : "bg-surface text-navy ring-1 ring-mist hover:shadow-md"
  }`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <button onClick={onClick} className={cls}>
      {body}
    </button>
  );
}

function Mini({ k, v }: { k: string; v: string }) {
  return (
    <div className="rounded-xl bg-paper p-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink/40">{k}</p>
      <p className="mt-0.5 text-sm font-black text-ink">{v}</p>
    </div>
  );
}

function KycBanner({ status, name }: { status: string; name: string }) {
  const pending = status === "pending";
  const rejected = status === "rejected";
  return (
    <div className="mx-auto max-w-2xl space-y-6 py-6">
      <div className="animate-fade-up text-center">
        <p className="text-sm font-semibold text-ink/50">Welcome, {name.split(" ")[0]}</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-navy">
          {pending ? "We're verifying your details" : "Get your credit line in 3 steps"}
        </h1>
      </div>
      <div className="panel p-8 text-center">
        <span
          className={`mx-auto grid size-16 place-items-center rounded-2xl ${
            pending ? "bg-amber-50 text-amber-600" : rejected ? "bg-red-50 text-red-600" : "bg-ocean/10 text-ocean"
          }`}
        >
          {pending ? (
            <Clock3 className="size-7" />
          ) : rejected ? (
            <ShieldAlert className="size-7" />
          ) : (
            <Sparkles className="size-7" />
          )}
        </span>
        <p className="mt-5 text-lg font-extrabold text-navy">
          {pending ? "Verification in review" : rejected ? "Verification needs another look" : "Verify your identity"}
        </p>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink/55">
          {pending
            ? "Our team is reviewing your documents. Once approved, the AI model sets your credit limit and you can borrow instantly."
            : rejected
              ? "Some details couldn't be verified. Please check them and submit again."
              : "Share a few details and a sample ID. Our AI model then gives you a personal credit limit."}
        </p>
        {!pending && (
          <Link href="/onboarding" className="btn-main mt-6 inline-flex !px-6 !py-3">
            {rejected ? "Update details" : "Start verification"} <ArrowRight className="size-4" />
          </Link>
        )}
        <div className="mt-8 grid grid-cols-3 gap-3 text-left">
          {[
            ["1", "Personal details", "Name, mobile, city"],
            ["2", "Identity", "PAN (demo) + document"],
            ["3", "Finances", "Income & repayments"],
          ].map(([n, t, d]) => (
            <div key={n} className="rounded-2xl bg-paper p-3 ring-1 ring-mist">
              <span className="text-xs font-black text-ocean">STEP {n}</span>
              <p className="mt-1 text-sm font-bold text-navy">{t}</p>
              <p className="text-xs text-ink/45">{d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
