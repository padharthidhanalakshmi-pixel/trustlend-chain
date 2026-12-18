"use client";

import { useEffect, useState } from "react";
import { PanelSkeleton } from "./Loaders";
import { ErrorNote, inr } from "@/components/lend/ui";
import { customer } from "@/lib/api";
import { TENURES } from "@/lib/tenure";
import { notification } from "@/utils/scaffold-eth";
import { ArrowDown, ArrowUp, Ban, Loader2, Plus, Save, Trash2 } from "lucide-react";

/** The limit ladder as a staircase; `tier` highlights where the signed-in customer stands. */
export function Ladder({ ladder, tier }: { ladder: number[]; tier?: number }) {
  const top = ladder[ladder.length - 1] || 1;
  return (
    <div className="flex items-end gap-1.5 overflow-x-auto pb-1">
      {ladder.map((v, i) => (
        <div key={i} className="flex min-w-14 flex-1 flex-col items-center gap-1">
          <span className={`text-[11px] font-bold ${i === tier ? "text-ocean" : "text-ink/45"}`}>{inr(v)}</span>
          <div
            className={`w-full rounded-t-lg transition-all ${
              tier === undefined ? "bg-ocean/70" : i < tier ? "bg-ocean/40" : i === tier ? "bg-ocean" : "bg-mist"
            }`}
            style={{ height: `${24 + (v / top) * 96}px` }}
          />
          <span className="text-[10px] font-semibold text-ink/40">
            {i === tier ? "You" : i === 0 ? "Start" : `Step ${i + 1}`}
          </span>
        </div>
      ))}
    </div>
  );
}

const RULES = [
  {
    icon: ArrowUp,
    tone: "bg-emerald-50 text-emerald-700",
    title: "Pay every EMI on time → limit goes up",
    text: "When a loan is fully repaid with no late instalment, you move one step up the ladder.",
  },
  {
    icon: ArrowDown,
    tone: "bg-amber-50 text-amber-700",
    title: "Pay late → limit goes down",
    text: "If any instalment of a loan was paid after its due date, you move one step down when the loan closes.",
  },
  {
    icon: Ban,
    tone: "bg-rose-50 text-rose-700",
    title: "Overdue EMI → borrowing paused",
    text: "While an instalment is overdue you cannot take a new loan. Pay it to unlock your limit again.",
  },
];

/** Customer-facing explanation of how limits and repayment periods work. */
export default function LoanPolicy({ tier }: { tier?: number }) {
  const [ladder, setLadder] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    customer
      .policy()
      .then(p => setLadder(p.ladder))
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!ladder) return <PanelSkeleton rows={3} />;

  return (
    <div className="space-y-6">
      <div className="panel space-y-4 p-6">
        <div>
          <p className="text-lg font-extrabold text-navy">Your limit grows as you repay</p>
          <p className="mt-1 text-sm text-ink/55">
            Everyone starts on the first step ({inr(ladder[0])}). The limit is never jumped straight to the top: it
            rises one step at a time, earned by repaying on time.
          </p>
        </div>
        <Ladder ladder={ladder} tier={tier} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {RULES.map(r => (
          <div key={r.title} className="panel space-y-2 p-5">
            <span className={`grid size-9 place-items-center rounded-xl ${r.tone}`}>
              <r.icon className="size-4" />
            </span>
            <p className="font-bold text-navy">{r.title}</p>
            <p className="text-sm text-ink/55">{r.text}</p>
          </div>
        ))}
      </div>
      <div className="panel space-y-3 p-6">
        <p className="font-extrabold text-navy">Repayment periods</p>
        <div className="flex flex-wrap gap-2">
          {TENURES.map(t => (
            <span key={t.code} className="rounded-full px-3 py-1.5 text-sm font-bold text-navy ring-1 ring-mist">
              {t.label}
            </span>
          ))}
        </div>
        <p className="text-sm text-ink/55">
          1-week and 15-day loans are repaid in one go at the end. Monthly loans are repaid in equal monthly EMIs.
          Interest is simple interest at the rate the lender approves, shown before any money is sent. You can close a
          loan early at any time with no extra charge.
        </p>
      </div>
      <p className="text-xs text-ink/40">
        Sandbox: all money in TrustLend is demo credit on the Sepolia test network. No real payments are made.
      </p>
    </div>
  );
}

/** Admin editor for the limit ladder. */
export function PolicyEditor() {
  const [ladder, setLadder] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    customer
      .policy()
      .then(p => setLadder(p.ladder))
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  async function save() {
    if (!ladder) return;
    setSaving(true);
    setError(null);
    try {
      const r = await customer.savePolicy(ladder);
      setLadder(r.ladder);
      notification.success(`Policy saved · ${r.customers} customer limit(s) updated`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  if (!ladder) return error ? <ErrorNote>{error}</ErrorNote> : <PanelSkeleton rows={3} />;

  const set = (i: number, v: number) => setLadder(l => l!.map((x, j) => (j === i ? v : x)));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="panel space-y-3 p-6">
        <p className="font-extrabold text-navy">Limit ladder</p>
        <p className="text-sm text-ink/55">
          Step 1 is the limit a customer gets when KYC is approved. Each loan repaid fully on time moves them up one
          step; a late instalment moves them down one step.
        </p>
        {ladder.map((v, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-16 text-xs font-bold text-ink/45">{i === 0 ? "Start" : `Step ${i + 1}`}</span>
            <input
              type="number"
              className="field"
              min={1000}
              step={1000}
              value={v}
              onChange={e => set(i, Number(e.target.value))}
            />
            <button
              className="rounded-lg p-2 text-ink/40 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
              disabled={ladder.length <= 2}
              onClick={() => setLadder(l => l!.filter((_, j) => j !== i))}
              aria-label="Remove step"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        <div className="flex gap-2 pt-2">
          <button
            className="btn-line"
            disabled={ladder.length >= 12}
            onClick={() => setLadder(l => [...l!, Math.round((l![l!.length - 1] * 1.5) / 1000) * 1000])}
          >
            <Plus className="size-4" /> Add step
          </button>
          <button className="btn-main" disabled={saving} onClick={save}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save policy
          </button>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <div className="panel space-y-4 p-6">
        <p className="font-extrabold text-navy">Preview</p>
        <Ladder ladder={ladder} />
        <ul className="space-y-1.5 text-sm text-ink/60">
          {RULES.map(r => (
            <li key={r.title}>• {r.title}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
