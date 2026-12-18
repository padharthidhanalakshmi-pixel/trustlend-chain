"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PanelSkeleton } from "./Loaders";
import { ErrorNote, inr } from "@/components/lend/ui";
import { api, customer } from "@/lib/api";
import { TENURES, instalments, totalDue } from "@/lib/tenure";
import type { LoanProduct } from "@/types/app";
import { ArrowRight, BrainCircuit, Check, Loader2, Lock, ShieldCheck } from "lucide-react";

export default function BorrowFlow() {
  const router = useRouter();
  const [products, setProducts] = useState<LoanProduct[] | null>(null);
  const [available, setAvailable] = useState<number | null>(null);
  const [kyc, setKyc] = useState<string | null>(null);
  const [overdue, setOverdue] = useState(false);
  const [pid, setPid] = useState("");
  const [amount, setAmount] = useState(0);
  const [tenure, setTenure] = useState("1m");
  const [purpose, setPurpose] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.products(), customer.overview()])
      .then(([ps, o]) => {
        const active = ps.filter(p => p.active);
        setProducts(active);
        setAvailable(o.available);
        setKyc(o.kyc_status);
        setOverdue(o.overdue);
        if (active[0]) {
          setPid(active[0].id);
          setAmount(
            Math.min(active[0].max_amount, Math.max(active[0].min_amount, Math.floor(o.available / 2 / 1000) * 1000)),
          );
        }
      })
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const p = products?.find(x => x.id === pid);
  const max = p && available !== null ? Math.min(p.max_amount, available) : 0;
  const tenures = useMemo(() => TENURES.filter(t => !p || (t.months ?? 1) <= p.max_tenure), [p]);
  const canBorrow = !!p && max >= p.min_amount;
  const amt = Math.min(Math.max(amount, p?.min_amount ?? 0), max);

  useEffect(() => {
    if (p && !tenures.some(t => t.code === tenure)) setTenure(tenures[Math.min(2, tenures.length - 1)].code);
  }, [p, tenures, tenure]);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setPhase(x => Math.min(x + 1, 3)), 4000);
    return () => clearInterval(t);
  }, [busy]);

  async function submit() {
    if (!p) return;
    setBusy(true);
    setPhase(0);
    setError(null);
    try {
      const loan = await api.loans.apply({
        product_id: p.id,
        amount: amt,
        tenure,
        purpose: purpose || undefined,
      });
      router.push(`/loans/${loan.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  if (error && !products) return <ErrorNote>{error}</ErrorNote>;
  if (!products || available === null) return <PanelSkeleton rows={4} />;
  if (kyc !== "verified")
    return (
      <div className="panel mx-auto max-w-lg p-8 text-center">
        <p className="text-lg font-extrabold text-navy">Verify your identity to borrow</p>
        <p className="mt-2 text-sm text-ink/55">It takes 2 minutes and unlocks your personal credit line.</p>
        <Link href={kyc === "pending" ? "/dashboard" : "/onboarding"} className="btn-main mt-5 inline-flex">
          {kyc === "pending" ? "Verification in review" : "Start verification"} <ArrowRight className="size-4" />
        </Link>
      </div>
    );

  if (busy)
    return (
      <div className="panel mx-auto max-w-md space-y-6 p-8 text-center">
        <BrainCircuit className="mx-auto size-10 animate-pulse text-ocean" />
        <p className="text-lg font-extrabold text-navy">Checking your application…</p>
        <ol className="mx-auto max-w-xs space-y-2 text-left text-sm">
          {[
            "Smart contract checking the request",
            "AI model scoring your credit risk",
            "Recording on the blockchain",
            "Sending to lenders",
          ].map((s, i) => (
            <li key={s} className={`flex items-center gap-2 ${i <= phase ? "text-ink" : "text-ink/35"}`}>
              {i < phase ? (
                <Check className="size-4 text-emerald-500" />
              ) : i === phase ? (
                <Loader2 className="size-4 animate-spin text-ocean" />
              ) : (
                <span className="size-4 rounded-full ring-1 ring-mist" />
              )}
              {s}
            </li>
          ))}
        </ol>
      </div>
    );

  const rate = p?.base_rate_bps ?? 1200;
  const opt = TENURES.find(t => t.code === tenure) ?? TENURES[2];
  const terms = { tenure_months: opt.months ?? 1, tenure_days: opt.days ?? null };
  const n = instalments(terms);
  const total = totalDue(amt, rate, terms);
  const emi = Math.ceil(total / n);

  return (
    <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-6">
        <div className="animate-fade-up">
          <h1 className="text-3xl font-black tracking-tight text-navy">Borrow</h1>
          <p className="mt-1 text-ink/55">
            You can borrow up to <b className="text-navy">{inr(available)}</b> right now.{" "}
            <Link href="/policy" className="font-semibold text-ocean hover:underline">
              How limits grow →
            </Link>{" "}
            ·{" "}
            <Link href="/calculator" className="font-semibold text-ocean hover:underline">
              Loan calculator
            </Link>
          </p>
        </div>

        <div className="panel space-y-6 p-6">
          <div>
            <p className="mb-2 text-sm font-semibold text-navy">What is it for?</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {products.map(x => (
                <button
                  key={x.id}
                  onClick={() => setPid(x.id)}
                  className={`rounded-2xl p-3 text-left ring-1 transition ${x.id === pid ? "bg-ocean/10 ring-ocean" : "ring-mist hover:bg-paper"}`}
                >
                  <span className="block text-sm font-bold text-navy">{x.name}</span>
                  <span className="block text-xs text-ink/50">from {(x.base_rate_bps / 100).toFixed(1)}% p.a.</span>
                </button>
              ))}
            </div>
          </div>

          {canBorrow ? (
            <>
              <div>
                <div className="flex items-end justify-between">
                  <p className="text-sm font-semibold text-navy">Amount</p>
                  <div className="flex items-center rounded-xl px-3 ring-1 ring-mist focus-within:ring-ocean">
                    <span className="font-bold text-ink/50">₹</span>
                    <input
                      className="w-32 bg-transparent py-1.5 pl-1 text-right text-2xl font-black text-navy outline-none"
                      inputMode="numeric"
                      value={amount ? amount.toLocaleString("en-IN") : ""}
                      onChange={e => setAmount(Number(e.target.value.replace(/\D/g, "")) || 0)}
                      onBlur={() => setAmount(amt)}
                      aria-label="Loan amount in rupees"
                    />
                  </div>
                </div>
                <input
                  type="range"
                  className="range range-primary mt-3"
                  min={p!.min_amount}
                  max={max}
                  step={1000}
                  value={amt}
                  onChange={e => setAmount(Number(e.target.value))}
                />
                <div className="mt-1 flex justify-between text-xs text-ink/45">
                  <span>{inr(p!.min_amount)}</span>
                  <span>{inr(max)}</span>
                </div>
              </div>

              <div>
                <p className="mb-2 text-sm font-semibold text-navy">Pay back over</p>
                <div className="flex flex-wrap gap-2">
                  {tenures.map(t => (
                    <button
                      key={t.code}
                      onClick={() => setTenure(t.code)}
                      className={`rounded-full px-4 py-2 text-sm font-bold ring-1 transition ${
                        t.code === tenure
                          ? "bg-ocean/15 text-ocean ring-ocean shadow-[0_0_18px_rgb(242_166_90/0.25)]"
                          : "text-ink/60 ring-mist hover:bg-paper"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-navy">Purpose (optional)</span>
                <input
                  className="field"
                  value={purpose}
                  onChange={e => setPurpose(e.target.value)}
                  placeholder="e.g. Laptop for an online course"
                />
              </label>
            </>
          ) : (
            <p className="rounded-2xl bg-amber-50 p-4 text-sm font-semibold text-amber-800">
              {overdue
                ? "You have an overdue EMI. Pay it from Home to unlock borrowing again."
                : `Your available limit (${inr(available)}) is below the minimum for ${p?.name} (${inr(p?.min_amount)}). Repay an existing loan to free up your limit.`}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-4 lg:pt-[72px]">
        <div className="panel sticky top-24 space-y-5 p-6">
          <p className="text-sm font-extrabold text-navy">Summary</p>
          <div className="rounded-2xl bg-gradient-to-br from-ocean to-steel p-5 text-white">
            <p className="text-xs uppercase tracking-wider text-white/70">
              {n === 1 ? "Repay in one go" : "Estimated EMI"}
            </p>
            <p className="text-4xl font-black">
              {inr(canBorrow ? emi : 0)}
              {n > 1 && <span className="text-base font-semibold text-white/70">/month</span>}
            </p>
            <p className="mt-1 text-xs text-white/70">
              {opt.days ? `due ${opt.label} after the money arrives` : `for ${opt.label}`}
            </p>
          </div>
          <dl className="space-y-2 text-sm">
            <Row k="Loan amount" v={inr(amt)} />
            <Row k="Interest (from)" v={`${(rate / 100).toFixed(1)}% p.a.`} />
            <Row k="Total to repay (est.)" v={inr(canBorrow ? total : 0)} />
          </dl>
          <p className="text-xs leading-relaxed text-ink/50">
            Your final rate depends on the AI risk score and the lender&apos;s decision. You&apos;ll see it before money
            is sent.
          </p>
          {error && <ErrorNote>{error}</ErrorNote>}
          <button className="btn-main w-full !py-3.5" disabled={!canBorrow} onClick={submit}>
            <Lock className="size-4" /> Apply for {inr(amt)}
          </button>
          <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink/40">
            <ShieldCheck className="size-3.5" /> Every step is recorded on the blockchain
          </p>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink/50">{k}</dt>
      <dd className="font-bold text-navy">{v}</dd>
    </div>
  );
}
