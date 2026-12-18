"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, ErrorNote, FactorBars, ScoreGauge, inr } from "./ui";
import { api } from "@/lib/api";
import { SAMPLE_APPLICANTS, predict, suggestedRateBps, templateExplanation } from "@/lib/risk";
import type { Applicant, LoanProduct } from "@/types/app";
import { BrainCircuit, Loader2, ShieldCheck, Sparkles } from "lucide-react";

type Fields = Applicant & { amount: number; tenure: number };

const FIELDS: { key: keyof Applicant; label: string; hint: string; step: number; pct?: boolean }[] = [
  { key: "monthly_income", label: "Monthly income (₹)", hint: "Sample figure", step: 1000 },
  { key: "existing_emi", label: "Existing EMIs (₹/month)", hint: "Other loan repayments", step: 500 },
  { key: "on_time_ratio", label: "On-time repayments (%)", hint: "Past repayment history", step: 1, pct: true },
  { key: "missed_payments_12m", label: "Missed payments (12 mo)", hint: "Count", step: 1 },
  { key: "employment_years", label: "Years employed", hint: "Current job / business", step: 0.5 },
  { key: "credit_utilization", label: "Credit utilisation (%)", hint: "Card / credit-line usage", step: 1, pct: true },
  { key: "savings_months", label: "Savings buffer (months)", hint: "Savings ÷ monthly income", step: 0.5 },
];

const STEPS = ["Contract rule check", "Running AI risk model", "Recording hash-linked ledger", "Anchoring on Sepolia"];

export default function ApplyForm({ products }: { products: LoanProduct[] }) {
  const router = useRouter();
  const [productId, setProductId] = useState(products[0]?.id ?? "");
  const [purpose, setPurpose] = useState("");
  const [f, setF] = useState<Fields>(() => ({ ...SAMPLE_APPLICANTS.average.a, amount: 150_000, tenure: 24 }));
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const product = products.find(p => p.id === productId);

  const preview = useMemo(() => {
    try {
      if (!(f.monthly_income > 0 && f.amount > 0 && f.tenure > 0)) return null;
      const r = predict(f, f.amount, f.tenure);
      return { ...r, text: templateExplanation(r.category, r.pd, r.factors) };
    } catch {
      return null;
    }
  }, [f]);

  const set = (k: keyof Fields, v: string, pctField = false) =>
    setF(prev => ({ ...prev, [k]: pctField ? Number(v) / 100 : Number(v) }));

  function fill(kind: keyof typeof SAMPLE_APPLICANTS) {
    const s = SAMPLE_APPLICANTS[kind];
    const p = product ?? products[0];
    setF({
      ...s.a,
      amount: p ? Math.min(Math.max(s.amount, p.min_amount), p.max_amount) : s.amount,
      tenure: p ? Math.min(s.tenure, p.max_tenure) : s.tenure,
    });
    setPurpose(
      kind === "risky"
        ? "Shop inventory restock"
        : kind === "strong"
          ? "Laptop and certification course"
          : "Home appliance purchase",
    );
  }

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setStep(0);
    const timer = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 2200);
    try {
      const { amount, tenure, ...applicant } = f;
      const loan = await api.loans.apply({ product_id: productId, amount, tenure_months: tenure, purpose, applicant });
      router.push(`/loans/${loan.id}?new=1`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    } finally {
      clearInterval(timer);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="space-y-6">
        <Card title="Loan details">
          <div className="grid gap-3 sm:grid-cols-3">
            {products.map(p => (
              <button
                type="button"
                key={p.id}
                onClick={() => setProductId(p.id)}
                className={`rounded-2xl p-4 text-left ring-1 transition ${
                  p.id === productId ? "bg-ocean/10 ring-2 ring-ocean" : "bg-surface ring-mist hover:ring-ocean/40"
                }`}
              >
                <p className="text-sm font-extrabold text-ink">{p.name}</p>
                <p className="mt-1 text-xs text-ink/50">
                  {inr(p.min_amount)}–{inr(p.max_amount)} · up to {p.max_tenure} mo
                </p>
                <p className="mt-1 text-xs font-bold text-ocean">from {(p.base_rate_bps / 100).toFixed(1)}% p.a.</p>
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Num
              label="Amount (₹)"
              value={f.amount}
              step={1000}
              onChange={v => set("amount", v)}
              hint={product ? `${inr(product.min_amount)}–${inr(product.max_amount)}` : ""}
            />
            <Num
              label="Tenure (months)"
              value={f.tenure}
              step={1}
              onChange={v => set("tenure", v)}
              hint={product ? `max ${product.max_tenure}` : ""}
            />
            <label className="block space-y-1.5 sm:col-span-2">
              <span className="text-sm font-semibold text-navy">Purpose</span>
              <input
                className="field"
                value={purpose}
                maxLength={200}
                onChange={e => setPurpose(e.target.value)}
                placeholder="e.g. Laptop for an online course"
              />
            </label>
          </div>
        </Card>

        <Card
          title="Financial profile (synthetic)"
          subtitle="No real bank data, ID numbers or protected attributes are collected."
          action={
            <div className="flex flex-wrap gap-1.5">
              {(["strong", "average", "risky"] as const).map(k => (
                <button
                  key={k}
                  type="button"
                  onClick={() => fill(k)}
                  className="chip !cursor-pointer hover:bg-ocean/10"
                >
                  <Sparkles className="size-3" /> {k} sample
                </button>
              ))}
            </div>
          }
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map(x => (
              <Num
                key={x.key}
                label={x.label}
                hint={x.hint}
                step={x.step}
                value={x.pct ? Math.round(f[x.key] * 100) : f[x.key]}
                onChange={v => set(x.key, v, x.pct)}
              />
            ))}
          </div>
        </Card>
      </div>

      <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
        <Card
          title={
            <span className="flex items-center gap-2">
              <BrainCircuit className="size-4 text-ocean" /> Live AI risk preview
            </span>
          }
          subtitle="Same trained model the server uses. Final result is recorded on submit."
        >
          {preview ? (
            <>
              <ScoreGauge score={preview.score} category={preview.category} />
              <p className="mt-4 rounded-xl bg-paper p-3 text-sm leading-relaxed text-ink/70">{preview.text}</p>
              <div className="mt-4">
                <FactorBars factors={preview.factors} limit={5} />
              </div>
              {product && (
                <p className="mt-4 text-xs text-ink/50">
                  Indicative rate for {preview.category} risk:{" "}
                  <b className="text-ink">
                    {(suggestedRateBps(preview.category, product.base_rate_bps) / 100).toFixed(1)}% p.a.
                  </b>
                  {preview.category === "High" && f.amount > 50_000 && (
                    <span className="mt-1 block font-semibold text-red-600">
                      Smart-contract policy blocks approval of High-risk loans above ₹50,000.
                    </span>
                  )}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink/45">Fill in income, amount and tenure to see a preview.</p>
          )}
        </Card>

        {error && <ErrorNote>{error}</ErrorNote>}
        <button className="btn-main w-full !py-3.5 text-base" disabled={loading || !productId}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
          {loading ? STEPS[step] + "…" : "Submit application"}
        </button>
        <p className="text-center text-xs text-ink/45">
          First submission may take ~20s while your identity is registered on-chain.
        </p>
      </div>
    </form>
  );
}

function Num({
  label,
  hint,
  value,
  step,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  step: number;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold text-navy">{label}</span>
        {hint && <span className="text-[11px] text-ink/40">{hint}</span>}
      </span>
      <input
        className="field"
        type="number"
        min={0}
        step={step}
        value={Number.isFinite(value) ? value : ""}
        onChange={e => onChange(e.target.value)}
        required
      />
    </label>
  );
}
