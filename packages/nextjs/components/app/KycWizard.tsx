"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/lend/ui";
import { customer } from "@/lib/api";
import type { FinanceProfile } from "@/types/app";
import { ArrowLeft, ArrowRight, Check, FileUp, Info, Loader2, Lock } from "lucide-react";

const STEPS = ["Personal", "Identity", "Finances", "Security"] as const;

type Form = {
  full_name: string;
  phone: string;
  city: string;
  id_number: string;
  file: File | null;
  income: string;
  emi: string;
  years: string;
  utilization: string;
  savings: string;
  ontime: string;
  missed: string;
  pin: string;
  pin2: string;
  consent: boolean;
};

export default function KycWizard({ defaultName }: { defaultName: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<Form>({
    full_name: defaultName,
    phone: "",
    city: "",
    id_number: "",
    file: null,
    income: "",
    emi: "0",
    years: "",
    utilization: "30",
    savings: "",
    ontime: "95",
    missed: "0",
    pin: "",
    pin2: "",
    consent: false,
  });
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF(s => ({ ...s, [k]: e.target.value }));

  const valid = [
    f.full_name.trim().length >= 3 && /^\d{10}$/.test(f.phone) && f.city.trim().length >= 2,
    /^DEMO\d{8}$/.test(f.id_number) && !!f.file,
    Number(f.income) >= 5000 && Number(f.emi) < Number(f.income) && f.years !== "" && f.savings !== "",
    /^\d{4}$/.test(f.pin) && f.pin === f.pin2 && f.consent,
  ];

  async function submit() {
    setBusy(true);
    setError(null);
    const finance: FinanceProfile = {
      monthly_income: Number(f.income),
      existing_emi: Number(f.emi),
      employment_years: Number(f.years),
      credit_utilization: Number(f.utilization) / 100,
      savings_months: Number(f.savings),
      on_time_ratio: Number(f.ontime) / 100,
      missed_payments_12m: Number(f.missed),
    };
    const fd = new FormData();
    fd.append("full_name", f.full_name);
    fd.append("phone", f.phone);
    fd.append("city", f.city);
    fd.append("id_number", f.id_number);
    fd.append("document", f.file!);
    fd.append("finance", JSON.stringify(finance));
    fd.append("pin", f.pin);
    try {
      await customer.kyc.submit(fd);
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="animate-fade-up">
        <h1 className="text-3xl font-black tracking-tight text-navy">Verify your identity</h1>
        <p className="mt-1 text-ink/55">Takes about 2 minutes. Your details are reviewed by our team.</p>
      </div>

      {/* progress */}
      <ol className="flex items-center">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center last:flex-none">
            <span
              className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-black ${
                i < step
                  ? "bg-emerald-500 text-white"
                  : i === step
                    ? "bg-gradient-to-br from-ocean to-steel text-white"
                    : "bg-paper text-ink/35 ring-1 ring-mist"
              }`}
            >
              {i < step ? <Check className="size-4" /> : i + 1}
            </span>
            <span className={`ml-2 hidden text-xs font-bold sm:inline ${i <= step ? "text-navy" : "text-ink/40"}`}>
              {s}
            </span>
            {i < STEPS.length - 1 && (
              <span className={`mx-3 h-0.5 flex-1 rounded ${i < step ? "bg-emerald-400" : "bg-mist"}`} />
            )}
          </li>
        ))}
      </ol>

      <div className="panel space-y-5 p-6">
        {step === 0 && (
          <>
            <Field label="Full name">
              <input className="field" value={f.full_name} onChange={set("full_name")} placeholder="As on your ID" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Mobile number" hint="Use a sample number">
                <input
                  className="field"
                  inputMode="numeric"
                  maxLength={10}
                  value={f.phone}
                  onChange={e => setF(s => ({ ...s, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                  placeholder="9876543210"
                />
              </Field>
              <Field label="City">
                <input className="field" value={f.city} onChange={set("city")} placeholder="Hyderabad" />
              </Field>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <Note>
              This is a demonstration platform. <b>Do not enter a real Aadhaar or PAN.</b> Use a synthetic demo ID in
              the format <span className="font-mono font-bold">DEMO12345678</span> and a sample document.
            </Note>
            <Field label="Demo ID number">
              <input
                className="field font-mono uppercase tracking-wider"
                maxLength={12}
                value={f.id_number}
                onChange={e => setF(s => ({ ...s, id_number: e.target.value.toUpperCase().replace(/\s/g, "") }))}
                placeholder="DEMO12345678"
              />
            </Field>
            <Field
              label="ID document"
              hint="Image or PDF, up to 5 MB. Stored on IPFS; its fingerprint is checked on review."
            >
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-mist p-4 hover:bg-paper">
                <span className="grid size-10 place-items-center rounded-xl bg-ocean/10 text-ocean">
                  <FileUp className="size-5" />
                </span>
                <span className="text-sm">
                  <span className="block font-bold text-navy">{f.file ? f.file.name : "Choose a file"}</span>
                  <span className="text-xs text-ink/45">
                    {f.file ? `${(f.file.size / 1024).toFixed(0)} KB` : "Sample ID card image or PDF"}
                  </span>
                </span>
                <input
                  type="file"
                  className="hidden"
                  accept="image/*,application/pdf"
                  onChange={e => setF(s => ({ ...s, file: e.target.files?.[0] ?? null }))}
                />
              </label>
            </Field>
          </>
        )}

        {step === 2 && (
          <>
            <Note>
              Sample figures only. The AI model uses these to set your first credit limit; after that, your real
              repayment history on TrustLend takes over.
            </Note>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Monthly income (₹)">
                <input
                  className="field"
                  inputMode="numeric"
                  value={f.income}
                  onChange={set("income")}
                  placeholder="45000"
                />
              </Field>
              <Field label="Existing EMIs (₹ / month)">
                <input className="field" inputMode="numeric" value={f.emi} onChange={set("emi")} />
              </Field>
              <Field label="Years in current job">
                <input className="field" inputMode="decimal" value={f.years} onChange={set("years")} placeholder="3" />
              </Field>
              <Field label="Savings (months of expenses)">
                <input
                  className="field"
                  inputMode="decimal"
                  value={f.savings}
                  onChange={set("savings")}
                  placeholder="4"
                />
              </Field>
              <Field label={`Credit utilisation · ${f.utilization}%`}>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={f.utilization}
                  onChange={set("utilization")}
                  className="range range-primary range-sm"
                />
              </Field>
              <Field label={`Past repayments on time · ${f.ontime}%`}>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={f.ontime}
                  onChange={set("ontime")}
                  className="range range-primary range-sm"
                />
              </Field>
              <Field label="Missed payments (last 12 months)">
                <select className="field" value={f.missed} onChange={set("missed")}>
                  {[0, 1, 2, 3, 4, 5, 6].map(n => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Set a 4-digit payment PIN" hint="You'll enter it to approve every payment.">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="field text-center font-mono text-lg tracking-[0.6em]"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  value={f.pin}
                  onChange={e => setF(s => ({ ...s, pin: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                />
                <input
                  className="field text-center font-mono text-lg tracking-[0.6em]"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="confirm"
                  value={f.pin2}
                  onChange={e => setF(s => ({ ...s, pin2: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                />
              </div>
            </Field>
            {f.pin2.length === 4 && f.pin !== f.pin2 && (
              <p className="text-sm font-semibold text-red-600">PINs don&apos;t match.</p>
            )}
            <label className="flex items-start gap-3 rounded-2xl bg-paper p-4 text-sm ring-1 ring-mist">
              <input
                type="checkbox"
                className="checkbox checkbox-primary checkbox-sm mt-0.5"
                checked={f.consent}
                onChange={e => setF(s => ({ ...s, consent: e.target.checked }))}
              />
              <span className="text-ink/70">
                I confirm these are synthetic demo details, and I agree that a fingerprint (hash) of my verified
                identity is recorded on the blockchain. No personal data is stored on-chain.
              </span>
            </label>
          </>
        )}

        {error && <ErrorNote>{error}</ErrorNote>}

        <div className="flex gap-3 pt-2">
          {step > 0 && (
            <button className="btn-line !py-3" onClick={() => setStep(s => s - 1)} disabled={busy}>
              <ArrowLeft className="size-4" /> Back
            </button>
          )}
          {step < STEPS.length - 1 ? (
            <button className="btn-main flex-1 !py-3" disabled={!valid[step]} onClick={() => setStep(s => s + 1)}>
              Continue <ArrowRight className="size-4" />
            </button>
          ) : (
            <button className="btn-main flex-1 !py-3" disabled={!valid[3] || busy} onClick={submit}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />} Submit for verification
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-navy">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-ink/45">{hint}</span>}
    </label>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-2xl bg-ocean/10 p-3 text-xs leading-relaxed text-navy/80">
      <Info className="mt-0.5 size-4 shrink-0 text-ocean" />
      <span>{children}</span>
    </p>
  );
}
