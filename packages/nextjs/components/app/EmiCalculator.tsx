"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { inr } from "@/components/lend/ui";
import { TENURES, instalments, totalDue } from "@/lib/tenure";
import { ArrowRight, Calculator } from "lucide-react";

const MIN = 1_000;
const MAX = 1_50_000;

/**
 * Loan calculator using the same maths as the smart contract (flat simple interest,
 * equal monthly EMIs; 1-week / 15-day loans are one repayment with interest pro-rated by days).
 */
export default function EmiCalculator({ showApply = true }: { showApply?: boolean }) {
  const [amount, setAmount] = useState(25_000);
  const [typed, setTyped] = useState("25,000");
  const [code, setCode] = useState("3m");
  const [rate, setRate] = useState(14);

  const opt = TENURES.find(t => t.code === code)!;
  const terms = { tenure_months: opt.months ?? 1, tenure_days: opt.days ?? null };
  const n = instalments(terms);
  const total = totalDue(amount, Math.round(rate * 100), terms);
  const interest = total - amount;
  const emi = Math.ceil(total / n);
  const share = total ? (amount / total) * 100 : 100;

  const rows = useMemo(() => {
    const out: { n: number; pay: number; principal: number; interest: number; left: number }[] = [];
    let left = total;
    for (let i = 1; i <= n; i++) {
      const pay = i === n ? left : emi;
      const principal = i === n ? amount - Math.floor(amount / n) * (n - 1) : Math.floor(amount / n);
      left -= pay;
      out.push({ n: i, pay, principal, interest: pay - principal, left });
    }
    return out;
  }, [amount, total, emi, n]);

  function setFromText(v: string) {
    const num = Number(v.replace(/\D/g, "")) || 0;
    setTyped(num ? num.toLocaleString("en-IN") : "");
    if (num >= MIN) setAmount(Math.min(MAX, num));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="panel space-y-6 p-6">
        <p className="flex items-center gap-2 font-extrabold text-navy">
          <Calculator className="size-5 text-ocean" /> Loan calculator
        </p>

        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-navy">Loan amount</span>
            <div className="flex items-center rounded-xl px-3 ring-1 ring-mist focus-within:ring-ocean">
              <span className="font-bold text-ink/50">₹</span>
              <input
                className="w-32 bg-transparent py-2 pl-1 text-right text-lg font-black text-navy outline-none"
                inputMode="numeric"
                value={typed}
                onChange={e => setFromText(e.target.value)}
                onBlur={() => setTyped(amount.toLocaleString("en-IN"))}
                aria-label="Loan amount in rupees"
              />
            </div>
          </div>
          <input
            type="range"
            className="range range-primary mt-3"
            min={MIN}
            max={MAX}
            step={500}
            value={amount}
            onChange={e => {
              setAmount(Number(e.target.value));
              setTyped(Number(e.target.value).toLocaleString("en-IN"));
            }}
          />
          <div className="mt-1 flex justify-between text-xs text-ink/45">
            <span>{inr(MIN)}</span>
            <span>{inr(MAX)}</span>
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-navy">Pay back over</p>
          <div className="flex flex-wrap gap-2">
            {TENURES.map(t => (
              <button
                key={t.code}
                onClick={() => setCode(t.code)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-bold ring-1 transition ${
                  t.code === code
                    ? "bg-ocean/15 text-ocean ring-ocean shadow-[0_0_18px_rgb(242_166_90/0.25)]"
                    : "text-ink/60 ring-mist hover:bg-paper"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-navy">Interest rate</span>
            <span className="text-lg font-black text-navy">{rate.toFixed(1)}% p.a.</span>
          </div>
          <input
            type="range"
            className="range range-primary mt-3"
            min={8}
            max={30}
            step={0.5}
            value={rate}
            onChange={e => setRate(Number(e.target.value))}
          />
          <p className="mt-1 text-xs text-ink/45">
            Your actual rate comes from the AI risk score and the lender&apos;s decision.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-[24px] bg-gradient-to-br from-ocean to-steel p-6 text-white shadow-[0_20px_50px_rgb(0_0_0/0.25)]">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/70">
            {n === 1 ? `Repay once, after ${opt.label}` : `Monthly EMI × ${n}`}
          </p>
          <p className="mt-1 text-5xl font-black">{inr(emi)}</p>
          <div className="mt-5 h-3 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-surface" style={{ width: `${share}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-xs text-white/80">
            <span>Principal {inr(amount)}</span>
            <span>Interest {inr(interest)}</span>
          </div>
          <div className="mt-4 flex items-end justify-between border-t border-white/20 pt-4">
            <span className="text-sm text-white/75">Total you pay</span>
            <span className="text-2xl font-black">{inr(total)}</span>
          </div>
        </div>

        <div className="panel overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-paper text-xs uppercase tracking-wider text-ink/45">
              <tr>
                <th className="px-4 py-2.5 text-left">{n === 1 ? "Payment" : "EMI"}</th>
                <th className="px-4 py-2.5 text-right">Pay</th>
                <th className="px-4 py-2.5 text-right">Interest</th>
                <th className="px-4 py-2.5 text-right">Left</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-mist">
              {rows.map(r => (
                <tr key={r.n}>
                  <td className="px-4 py-2 font-semibold text-navy">#{r.n}</td>
                  <td className="px-4 py-2 text-right font-bold text-navy">{inr(r.pay)}</td>
                  <td className="px-4 py-2 text-right text-ink/55">{inr(r.interest)}</td>
                  <td className="px-4 py-2 text-right text-ink/55">{inr(r.left)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showApply && (
          <Link href="/borrow" className="btn-main w-full !py-3">
            Apply for a loan <ArrowRight className="size-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
