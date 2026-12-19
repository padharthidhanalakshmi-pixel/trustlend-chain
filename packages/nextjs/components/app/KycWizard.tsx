"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ErrorNote } from "@/components/lend/ui";
import { type LockerCheck, type LockerRecord, customer } from "@/lib/api";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileUp,
  Info,
  Loader2,
  Lock,
  Mail,
  Search,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";

const STEPS = ["Details", "Verify", "Finances", "Security"] as const;
type Method = "digilocker" | "manual";

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const fmtDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

/**
 * KYC in four steps:
 * 1. Details — the customer types a demo PAN (DEMO + 8 digits), name, date of birth and city and taps Fetch:
 *    the ID's digits pick their synthetic credit-bureau record, everything is locked, and the PAN card is emailed.
 * 2. Verify — DigiLocker (demo): redirect to the consent page and Allow; or Manual: upload the emailed card,
 *    checked against the issued copy immediately.
 * 3. Finances — the fetched bureau record, read-only.
 * 4. Security — PIN, consent, then an animated check-by-check result.
 */
export default function KycWizard() {
  const router = useRouter();
  const params = useSearchParams();
  const returned = params.get("digilocker");
  const [step, setStep] = useState(returned ? 1 : 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [record, setRecord] = useState<LockerRecord | null>(null);
  const [consented, setConsented] = useState(false);
  const [form, setForm] = useState({ doc_number: "", full_name: "", dob: "", city: "" });
  const [fetching, setFetching] = useState(false);
  const [fetchChecks, setFetchChecks] = useState<LockerCheck[] | null>(null);
  const [mailNote, setMailNote] = useState<string | null>(null);

  const [method, setMethod] = useState<Method>("digilocker");
  const [file, setFile] = useState<File | null>(null);
  const [cardChecks, setCardChecks] = useState<LockerCheck[] | null>(null);
  const [cardOk, setCardOk] = useState(false);
  const [checkingCard, setCheckingCard] = useState(false);

  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ status: string; checks: LockerCheck[]; limit?: number } | null>(null);

  useEffect(() => {
    customer.kyc
      .locker()
      .then(s => {
        setRecord(s.record);
        setConsented(s.consented);
        if (!s.record) setStep(0);
      })
      .catch(e => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, []);

  async function doFetch() {
    setFetching(true);
    setError(null);
    setFetchChecks(null);
    try {
      const r = await customer.kyc.fetchDetails(form);
      setFetchChecks(r.checks);
      setRecord(r.record);
      setMailNote(
        /\.(test|demo)$/.test(r.email)
          ? "Demo accounts can't receive email — use Download card."
          : `Your PAN card PDF is on its way to ${r.email}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setFetching(false);
    }
  }

  async function resend() {
    setMailNote("Sending…");
    try {
      const r = await customer.kyc.emailLocker();
      setMailNote(r.sent ? `Sent again to ${r.email}.` : "Demo accounts can't receive email — use Download card.");
    } catch (e) {
      setMailNote(e instanceof Error ? e.message : String(e));
    }
  }

  async function pickCard(f: File | null) {
    setFile(f);
    setCardChecks(null);
    setCardOk(false);
    if (!f) return;
    setCheckingCard(true);
    const fd = new FormData();
    fd.append("document", f);
    try {
      const r = await customer.kyc.checkCard(fd);
      setCardChecks(r.checks);
      setCardOk(r.ok);
    } catch (e) {
      setCardChecks([{ label: "Document", ok: false, detail: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setCheckingCard(false);
    }
  }

  async function submit() {
    setSubmitting(true);
    setError(null);
    const fd = new FormData();
    fd.append("method", method);
    if (method === "manual" && file) fd.append("document", file);
    fd.append("pin", pin);
    try {
      const r = await customer.kyc.submit(fd);
      setResult({ status: r.status, checks: r.checks ?? [], limit: r.credit_limit });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setSubmitting(false);
    }
  }

  const formReady =
    /^DEMO\d{8}$/.test(form.doc_number) &&
    form.full_name.trim().length >= 3 &&
    !!form.dob &&
    form.city.trim().length >= 2;
  const valid = [
    !!record,
    method === "digilocker" ? consented : cardOk,
    !!record,
    /^\d{4}$/.test(pin) && pin === pin2 && agree,
  ];
  const fin = record?.finance;

  if (result) return <ResultView result={result} onDone={() => (router.push("/dashboard"), router.refresh())} />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="animate-fade-up">
        <h1 className="text-3xl font-black tracking-tight text-navy">Verify your identity</h1>
        <p className="mt-1 text-ink/55">
          Enter your demo PAN and details, fetch your record, then verify with DigiLocker (minutes) or manually (2–3
          days).
        </p>
      </div>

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
        {loading && (
          <div className="space-y-3">
            <div className="skeleton h-5 w-1/2" />
            <div className="skeleton h-14" />
            <div className="skeleton h-14" />
          </div>
        )}

        {/* ── 1. Details ── */}
        {!loading && step === 0 && !record && (
          <>
            <Note>
              Choose any demo PAN in the format <b className="font-mono">DEMO</b> + 8 digits (e.g.{" "}
              <span className="font-mono">DEMO12345678</span>) and enter your details.{" "}
              <b>Never use a real Aadhaar or PAN.</b> Your income and credit history are fetched from the synthetic
              credit bureau for that ID, and can&apos;t be typed in.
            </Note>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="PAN card number (demo)">
                <input
                  className="field font-mono uppercase tracking-wider"
                  maxLength={12}
                  placeholder="DEMO12345678"
                  value={form.doc_number}
                  onChange={e => setForm(f => ({ ...f, doc_number: e.target.value.toUpperCase().replace(/\s/g, "") }))}
                />
              </Field>
              <Field label="Full name">
                <input
                  className="field"
                  placeholder="Priya Sharma"
                  value={form.full_name}
                  onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
                />
              </Field>
              <Field label="Date of birth">
                <input
                  className="field"
                  type="date"
                  value={form.dob}
                  onChange={e => setForm(f => ({ ...f, dob: e.target.value }))}
                />
              </Field>
              <Field label="City">
                <input
                  className="field"
                  placeholder="Hyderabad"
                  value={form.city}
                  onChange={e => setForm(f => ({ ...f, city: e.target.value }))}
                />
              </Field>
            </div>
            <button className="btn-main w-full !py-3" disabled={!formReady || fetching} onClick={doFetch}>
              {fetching ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Fetch details
            </button>
            <p className="text-center text-[11px] text-ink/45">
              Once fetched, the ID is linked to you only and these details are locked.
            </p>
          </>
        )}

        {!loading && step === 0 && record && (
          <>
            {fetchChecks && <AnimatedChecks checks={fetchChecks} />}
            <Locked>
              Fetched and locked. PAN (demo) <b className="font-mono">{record.doc_number}</b> is linked to your account
              only.
            </Locked>
            <div className="grid gap-3 sm:grid-cols-2">
              <Value label="PAN card number (demo)" value={record.doc_number} mono />
              <Value label="Full name" value={record.full_name} />
              <Value label="Date of birth" value={fmtDate(record.dob)} />
              <Value label="City" value={record.city} />
              <Value label="Mobile (sample)" value={record.phone.replace(/^(\d{2})\d{6}(\d{2})$/, "$1******$2")} />
              <Value label="Bureau record" value={`#${record.bureau_row}`} />
            </div>
            <CardLinks note={mailNote} onResend={resend} />
          </>
        )}

        {/* ── 2. Verify ── */}
        {!loading && step === 1 && record && (
          <>
            {returned === "denied" && !consented && (
              <ErrorNote>You denied access on DigiLocker (demo). Allow it, or choose manual review.</ErrorNote>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <MethodCard
                active={method === "digilocker"}
                onClick={() => setMethod("digilocker")}
                icon={<Zap className="size-5" />}
                title="DigiLocker (demo)"
                time="Verified in a few minutes"
                text="Allow TrustLend to read your PAN card directly from the issuer."
              />
              <MethodCard
                active={method === "manual"}
                onClick={() => setMethod("manual")}
                icon={<Clock className="size-5" />}
                title="Manual review"
                time="Up to 2–3 days"
                text="Upload the PAN card PDF we emailed you. An admin reviews it."
              />
            </div>

            {method === "digilocker" ? (
              consented ? (
                <Locked>
                  Access allowed on DigiLocker (demo). Your PAN card will come straight from the issuer, so it
                  can&apos;t be swapped or edited.
                </Locked>
              ) : (
                <>
                  <Note>
                    You&apos;ll go to the DigiLocker (demo) page, see what TrustLend is asking for, and tap <b>Allow</b>
                    . Then you come back here.
                  </Note>
                  <a href="/digilocker" className="btn-main w-full !py-3">
                    Continue to DigiLocker (demo) <ExternalLink className="size-4" />
                  </a>
                </>
              )
            ) : (
              <>
                <Note>
                  Upload the PAN card PDF from your email. It is checked against the issued card right away: an edited
                  or different file is rejected immediately.
                </Note>
                <Upload
                  file={file}
                  accept="application/pdf"
                  hint="Your DigiLocker (demo) PAN card PDF"
                  onChange={pickCard}
                />
                {checkingCard && (
                  <p className="flex items-center gap-2 text-sm text-ink/60">
                    <Loader2 className="size-4 animate-spin" /> Checking the document…
                  </p>
                )}
                {cardChecks && <AnimatedChecks checks={cardChecks} />}
                {cardChecks && !cardOk && (
                  <ErrorNote>
                    Rejected: this file is not the card issued to you. Upload the PDF from your email.
                  </ErrorNote>
                )}
                <CardLinks note={mailNote} onResend={resend} tampered />
              </>
            )}
          </>
        )}

        {/* ── 3. Finances ── */}
        {!loading && step === 2 && fin && record && (
          <>
            <Locked>
              Fetched from the <b>synthetic credit bureau</b> (record #{record.bureau_row}, chosen by the digits of{" "}
              {record.doc_number}). Income and credit history can&apos;t be typed in or changed. In a real launch this
              comes from the Account Aggregator / credit bureau.
            </Locked>
            <div className="grid gap-3 sm:grid-cols-2">
              <Value label="Monthly income" value={inr(fin.monthly_income)} />
              <Value label="Existing EMIs / month" value={inr(fin.existing_emi)} />
              <Value label="Years in current job" value={String(fin.employment_years)} />
              <Value label="Savings" value={`${fin.savings_months} months of expenses`} />
              <Value label="Credit utilisation" value={`${Math.round(fin.credit_utilization * 100)}%`} />
              <Value label="Past repayments on time" value={`${Math.round(fin.on_time_ratio * 100)}%`} />
              <Value label="Missed payments (12 months)" value={String(fin.missed_payments_12m)} />
            </div>
          </>
        )}

        {/* ── 4. Security ── */}
        {!loading && step === 3 && (
          <>
            <Field label="Set a 4-digit payment PIN" hint="You'll enter it to approve every payment.">
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  className="field text-center font-mono text-lg tracking-[0.6em]"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="••••"
                  value={pin}
                  onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
                <input
                  className="field text-center font-mono text-lg tracking-[0.6em]"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="confirm"
                  value={pin2}
                  onChange={e => setPin2(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
              </div>
            </Field>
            {pin2.length === 4 && pin !== pin2 && (
              <p className="text-sm font-semibold text-red-600">PINs don&apos;t match.</p>
            )}
            <label className="flex items-start gap-3 rounded-2xl bg-paper p-4 text-sm ring-1 ring-mist">
              <input
                type="checkbox"
                className="checkbox checkbox-primary checkbox-sm mt-0.5"
                checked={agree}
                onChange={e => setAgree(e.target.checked)}
              />
              <span className="text-ink/70">
                I confirm these are synthetic demo details, and I agree that a fingerprint (hash) of my verified
                identity is recorded on the blockchain. No personal data is stored on-chain.
              </span>
            </label>
          </>
        )}

        {error && <ErrorNote>{error}</ErrorNote>}

        {!loading && (
          <div className="flex gap-3 pt-2">
            {step > 0 && (
              <button className="btn-line !py-3" onClick={() => setStep(s => s - 1)} disabled={submitting}>
                <ArrowLeft className="size-4" /> Back
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button className="btn-main flex-1 !py-3" disabled={!valid[step]} onClick={() => setStep(s => s + 1)}>
                Continue <ArrowRight className="size-4" />
              </button>
            ) : (
              <button
                className="btn-main flex-1 !py-3"
                disabled={!valid[3] || !valid[1] || submitting}
                onClick={submit}
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : method === "digilocker" ? (
                  <ShieldCheck className="size-4" />
                ) : (
                  <Lock className="size-4" />
                )}{" "}
                {method === "digilocker" ? "Verify with DigiLocker (demo)" : "Submit for manual review"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CardLinks({ note, onResend, tampered }: { note: string | null; onResend: () => void; tampered?: boolean }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="btn-line !py-2 text-xs" onClick={onResend}>
          <Mail className="size-3.5" /> Email card again
        </button>
        <a className="btn-line !py-2 text-xs" href="/api/kyc/locker/pdf">
          <Download className="size-3.5" /> Download card
        </a>
        {tampered && (
          <a className="text-xs text-ink/45 underline hover:text-ocean" href="/api/kyc/locker/pdf?tampered=1">
            Get an edited copy (to test a rejection)
          </a>
        )}
      </div>
      {note && <p className="text-xs text-ink/55">{note}</p>}
    </div>
  );
}

/** Reveals checks one by one, so each step of the verification is visible. */
export function AnimatedChecks({ checks }: { checks: LockerCheck[] }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const t = setInterval(() => setShown(n => (n >= checks.length ? n : n + 1)), 450);
    return () => clearInterval(t);
  }, [checks]);
  return (
    <ul className="space-y-2 rounded-2xl bg-paper p-4 ring-1 ring-mist">
      {checks.map((c, i) => (
        <li
          key={c.label}
          className={`flex gap-2.5 text-sm transition-opacity ${i < shown ? "opacity-100" : "opacity-40"}`}
        >
          <span
            className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${
              i >= shown
                ? "bg-mist text-ink/40"
                : c.ok
                  ? "bg-emerald-500/20 text-emerald-400"
                  : "bg-red-500/20 text-red-400"
            }`}
          >
            {i >= shown ? (
              <Loader2 className="size-3 animate-spin" />
            ) : c.ok ? (
              <Check className="size-3" />
            ) : (
              <X className="size-3" />
            )}
          </span>
          <span>
            <b className="text-navy">{c.label}</b>
            {i < shown && <span className="block break-all text-xs text-ink/50">{c.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ResultView({
  result,
  onDone,
}: {
  result: { status: string; checks: LockerCheck[]; limit?: number };
  onDone: () => void;
}) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), 450 * (result.checks.length + 1));
    return () => clearTimeout(t);
  }, [result.checks.length]);
  const verified = result.status === "verified";
  const pending = result.status === "pending";
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="panel space-y-5 p-6">
        <h1 className="text-3xl font-black tracking-tight text-navy">Verifying your identity</h1>
        <AnimatedChecks checks={result.checks} />
        {done && (
          <div
            className={`animate-fade-up rounded-2xl p-5 ring-1 ${verified ? "bg-emerald-500/10 ring-emerald-500/30" : pending ? "bg-amber-500/10 ring-amber-500/30" : "bg-red-500/10 ring-red-500/30"}`}
          >
            <p className="text-xl font-extrabold text-navy">
              {verified ? "✅ Verified" : pending ? "🕐 Sent for manual review" : "❌ Rejected"}
            </p>
            <p className="mt-1 text-sm text-ink/60">
              {verified
                ? `Your identity is verified and recorded on the blockchain. First credit limit: ${inr(result.limit ?? 5000)}.`
                : pending
                  ? "An admin will review your card within 2–3 days. We'll email you."
                  : "The document did not match. Go back and try again."}
            </p>
            <button className="btn-main mt-4 w-full !py-3" onClick={onDone}>
              Go to dashboard <ArrowRight className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Value({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-2xl bg-paper px-4 py-3 ring-1 ring-mist">
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-ink/45">{label}</span>
      <span className={`mt-0.5 flex items-center gap-1.5 font-bold text-navy ${mono ? "font-mono" : ""}`}>
        {value} <Lock className="size-3 text-ink/30" />
      </span>
    </div>
  );
}

function Locked({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-2xl bg-emerald-500/10 p-3 text-xs leading-relaxed text-navy/80 ring-1 ring-emerald-500/20">
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-400" />
      <span>{children}</span>
    </p>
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

function MethodCard(p: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  time: string;
  text: string;
}) {
  return (
    <button
      type="button"
      onClick={p.onClick}
      className={`rounded-2xl p-4 text-left ring-1 transition ${p.active ? "bg-ocean/10 ring-ocean" : "bg-paper ring-mist hover:ring-ocean/50"}`}
    >
      <span className="flex items-center gap-2 font-bold text-navy">
        <span className="text-ocean">{p.icon}</span>
        {p.title}
      </span>
      <span className="mt-1 block text-xs font-semibold text-ocean">{p.time}</span>
      <span className="mt-1.5 block text-xs leading-relaxed text-ink/55">{p.text}</span>
    </button>
  );
}

function Upload(p: { file: File | null; accept: string; hint: string; onChange: (f: File | null) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-mist p-4 hover:bg-paper">
      <span className="grid size-10 place-items-center rounded-xl bg-ocean/10 text-ocean">
        <FileUp className="size-5" />
      </span>
      <span className="text-sm">
        <span className="block font-bold text-navy">{p.file ? p.file.name : "Choose a file"}</span>
        <span className="text-xs text-ink/45">{p.file ? `${(p.file.size / 1024).toFixed(0)} KB` : p.hint}</span>
      </span>
      <input type="file" className="hidden" accept={p.accept} onChange={e => p.onChange(e.target.files?.[0] ?? null)} />
    </label>
  );
}
