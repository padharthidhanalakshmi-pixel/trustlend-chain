"use client";

import { useRef, useState } from "react";
import CaptchaBox from "@/components/CaptchaBox";
import { AnimatedChecks } from "@/components/app/KycWizard";
import type { LockerCheck } from "@/lib/api";
import { Check, FileUp, KeyRound, Loader2, Mail, ShieldCheck, TriangleAlert } from "lucide-react";

type Step = 0 | 1 | 2 | 3 | 4; // 0 captcha · 1 PAN card · 2 email code · 3 new PIN · 4 done

const STEPS = [
  { label: "Not a robot", icon: ShieldCheck },
  { label: "PAN card", icon: FileUp },
  { label: "Email code", icon: Mail },
  { label: "New PIN", icon: KeyRound },
];

async function post<T>(url: string, body: FormData | object): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    ...(body instanceof FormData
      ? { body }
      : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Forgot / change payment PIN: captcha → PAN card (demo) match → email code → new PIN + CONFIRM. */
export default function PinReset({ pinSet }: { pinSet: boolean }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>(0);
  const [pass, setPass] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [checks, setChecks] = useState<LockerCheck[] | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function restart() {
    setStep(0);
    setPass(null);
    setFile(null);
    setChecks(null);
    setDemoCode(null);
    setCode("");
    setPin("");
    setPin2("");
    setConfirm("");
    setError(null);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const sendCard = () =>
    run(async () => {
      const fd = new FormData();
      fd.append("pass", pass ?? "");
      if (file) fd.append("file", file);
      const r = await post<{ status: "sent" | "mismatch"; checks: LockerCheck[]; email?: string; demoCode?: string }>(
        "/api/auth/pin/start",
        fd,
      );
      setChecks(r.checks);
      if (r.status === "mismatch") {
        setError("That file is not your PAN card (demo). Upload the PDF we emailed you, unedited.");
        return;
      }
      setSentTo(r.email ?? "");
      setDemoCode(r.demoCode ?? null);
      setTimeout(() => setStep(2), 1200); // let the checks animate first
    });

  const sendCode = () =>
    run(async () => {
      await post("/api/auth/pin/verify", { code });
      setStep(3);
    });

  const savePin = () =>
    run(async () => {
      await post("/api/auth/pin/reset", { pin, pin2, confirm });
      setStep(4);
    });

  if (!open)
    return (
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-4">
          <span className="grid size-12 place-items-center rounded-2xl bg-ocean/10 text-ocean">
            <KeyRound className="size-6" />
          </span>
          <div>
            <p className="font-bold text-navy">Payment PIN</p>
            <p className="text-sm text-ink/55">
              {pinSet ? "Set · used to approve every payment" : "Not set yet: it's created when you finish KYC"}
            </p>
          </div>
        </div>
        <button
          className="btn-main"
          disabled={!pinSet}
          onClick={() => {
            restart();
            setOpen(true);
          }}
        >
          Forgot / change PIN
        </button>
      </div>
    );

  return (
    <div className="panel space-y-6 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-navy">Reset your payment PIN</h2>
        {step < 4 && (
          <button className="text-sm font-semibold text-ink/50 hover:text-navy" onClick={() => setOpen(false)}>
            Cancel
          </button>
        )}
      </div>

      {/* stepper */}
      <ol className="grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => {
          const done = step > i;
          const now = step === i;
          return (
            <li key={s.label} className="space-y-1.5">
              <div className={`h-1.5 rounded-full ${done ? "bg-glow" : now ? "bg-ocean" : "bg-mist"}`} />
              <p
                className={`flex items-center gap-1.5 text-xs font-semibold ${done ? "text-glow" : now ? "text-ocean" : "text-ink/40"}`}
              >
                {done ? <Check className="size-3.5" /> : <s.icon className="size-3.5" />}
                {s.label}
              </p>
            </li>
          );
        })}
      </ol>

      {step === 0 && (
        <div className="max-w-md space-y-4">
          <p className="text-sm text-ink/60">First, prove you&apos;re a person and not a script.</p>
          <CaptchaBox kind="picture" onPass={setPass} />
          <button className="btn-main" disabled={!pass} onClick={() => setStep(1)}>
            Continue
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="max-w-md space-y-4">
          <p className="text-sm text-ink/60">
            Upload your <b className="text-navy">PAN card (demo)</b>: the PDF we emailed after you fetched your details.
            It must match the issued card exactly; an edited or someone else&apos;s card is refused.
          </p>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-mist p-5 text-left transition hover:border-ocean/50 hover:bg-paper"
          >
            <FileUp className="size-6 shrink-0 text-ocean" />
            <span className="min-w-0">
              <b className="block truncate text-navy">{file ? file.name : "Choose your PAN card PDF"}</b>
              <span className="text-xs text-ink/50">
                {file ? `${(file.size / 1024).toFixed(1)} KB` : "PDF only · from your email or Identity page"}
              </span>
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={e => {
              setFile(e.target.files?.[0] ?? null);
              setChecks(null);
              setError(null);
            }}
          />
          <a className="inline-block text-xs text-ink/50 underline hover:text-ocean" href="/api/kyc/locker/pdf">
            Lost the email? Download your card again
          </a>
          {checks && <AnimatedChecks checks={checks} />}
          <button className="btn-main" disabled={!file || busy} onClick={sendCard}>
            {busy && <Loader2 className="size-4 animate-spin" />} Check card and email me a code
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="max-w-md space-y-4">
          <p className="text-sm text-ink/60">
            Card matched. We sent a 6-digit code to <b className="text-navy">{sentTo}</b>. It expires in 10 minutes.
          </p>
          {demoCode && (
            <p className="rounded-xl bg-amber-500/10 p-3 text-xs text-navy/85 ring-1 ring-amber-500/25">
              Demo account: <b>@trustlend.demo</b> addresses can&apos;t receive mail, so here is the code:{" "}
              <b className="font-mono text-base tracking-widest text-ocean">{demoCode}</b>
            </p>
          )}
          <input
            className="field text-center font-mono text-2xl tracking-[0.5em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            aria-label="Email code"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          <button className="btn-main" disabled={code.length !== 6 || busy} onClick={sendCode}>
            {busy && <Loader2 className="size-4 animate-spin" />} Verify code
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="max-w-md space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="text-sm font-semibold text-navy">New 4-digit PIN</span>
              <input
                className="field text-center font-mono text-xl tracking-[0.5em]"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-sm font-semibold text-navy">Repeat PIN</span>
              <input
                className="field text-center font-mono text-xl tracking-[0.5em]"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin2}
                onChange={e => setPin2(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
            </label>
          </div>
          {pin2.length === 4 && pin !== pin2 && (
            <p className="text-xs font-semibold text-error">The PINs don&apos;t match.</p>
          )}
          <div className="flex gap-3 rounded-xl bg-red-500/10 p-3 text-sm text-navy/85 ring-1 ring-red-500/25">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-red-400" />
            <span>Your old PIN stops working immediately. Every payment will need the new one.</span>
          </div>
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-navy">
              Type <b className="font-mono text-ocean">CONFIRM</b> to change your PIN
            </span>
            <input
              className="field font-mono tracking-widest"
              autoComplete="off"
              placeholder="CONFIRM"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
            />
          </label>
          <button
            className="btn-main"
            disabled={busy || pin.length !== 4 || pin !== pin2 || confirm !== "CONFIRM"}
            onClick={savePin}
          >
            {busy && <Loader2 className="size-4 animate-spin" />} Change PIN
          </button>
        </div>
      )}

      {step === 4 && (
        <div className="flex max-w-md flex-col items-start gap-4">
          <span className="grid size-14 place-items-center rounded-full bg-glow/15 text-glow">
            <Check className="size-7" strokeWidth={3} />
          </span>
          <div>
            <p className="text-lg font-bold text-navy">Payment PIN changed</p>
            <p className="text-sm text-ink/55">
              Use your new PIN for your next payment. We&apos;ve logged the change and notified you.
            </p>
          </div>
          <button className="btn-line" onClick={() => setOpen(false)}>
            Done
          </button>
        </div>
      )}

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300 ring-1 ring-red-500/20">{error}</p>
      )}
    </div>
  );
}
