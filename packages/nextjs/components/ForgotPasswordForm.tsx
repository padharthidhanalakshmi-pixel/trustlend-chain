"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import OtpInput from "@/components/OtpInput";
import { api } from "@/lib/api";
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, MailCheck } from "lucide-react";

type Step = "email" | "reset";

export default function ForgotPasswordForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function sendCode() {
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const r = await api.auth.resetStart({ email });
      setInfo(step === "reset" ? "A new code is on its way." : null);
      setStep("reset");
      setCode("");
      setCooldown(r.resendInSec);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function reset() {
    if (code.length !== 6) return setError("Enter the 6-digit code from your email.");
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    if (password !== confirm) return setError("Passwords don't match.");
    setLoading(true);
    setError(null);
    try {
      await api.auth.resetVerify({ email, code, password });
      router.push("/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }

  const errorBox = error && (
    <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>
  );

  if (step === "email") {
    return (
      <div className="w-full max-w-sm animate-fade-up">
        <Link
          href="/login"
          className="mb-6 flex w-fit items-center gap-1.5 text-sm font-semibold text-ink/50 hover:text-navy"
        >
          <ArrowLeft className="size-4" /> Back to log in
        </Link>
        <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-ice/60 to-mist/40 text-ocean ring-1 ring-mist">
          <KeyRound className="size-6" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-navy">Forgot password?</h1>
        <p className="mt-2 text-ink/55">Enter your account email and we&apos;ll send you a 6-digit code to reset it.</p>

        <form
          onSubmit={e => {
            e.preventDefault();
            sendCode();
          }}
          className="mt-8 space-y-4"
        >
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-navy">Email</span>
            <input
              className="field"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </label>
          {errorBox}
          <button className="btn-main w-full !py-3" disabled={loading}>
            {loading && <Loader2 className="size-4 animate-spin" />} Send reset code
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full max-w-sm animate-fade-up">
      <button
        onClick={() => {
          setStep("email");
          setError(null);
        }}
        className="mb-6 flex items-center gap-1.5 text-sm font-semibold text-ink/50 hover:text-navy"
      >
        <ArrowLeft className="size-4" /> Back
      </button>
      <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-ice/60 to-mist/40 text-ocean ring-1 ring-mist">
        <MailCheck className="size-6" />
      </span>
      <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-navy">Reset your password</h1>
      <p className="mt-2 text-ink/55">
        Enter the code we sent to <span className="font-semibold text-navy">{email}</span> and choose a new password.
      </p>

      <form
        onSubmit={e => {
          e.preventDefault();
          reset();
        }}
        className="mt-8 space-y-4"
      >
        <OtpInput
          value={code}
          onChange={v => {
            setCode(v);
            setError(null);
          }}
          disabled={loading}
          invalid={!!error && /code/i.test(error)}
        />
        <label className="block space-y-1.5 pt-2">
          <span className="text-sm font-semibold text-navy">New password</span>
          <div className="relative">
            <input
              className="field !pr-10"
              type={showPw ? "text" : "password"}
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowPw(s => !s)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink/40 hover:text-navy"
              aria-label={showPw ? "Hide password" : "Show password"}
            >
              {showPw ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-navy">Confirm new password</span>
          <input
            className="field"
            type={showPw ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            required
          />
        </label>

        {errorBox}
        {info && !error && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 ring-1 ring-emerald-100">{info}</p>
        )}

        <button className="btn-main w-full !py-3" disabled={loading || code.length !== 6}>
          {loading && <Loader2 className="size-4 animate-spin" />} Reset password & log in
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink/55">
        Didn&apos;t get it? Check spam, or{" "}
        {cooldown > 0 ? (
          <span className="font-semibold text-ink/40">resend in {cooldown}s</span>
        ) : (
          <button onClick={sendCode} disabled={loading} className="font-bold text-ocean hover:underline">
            resend code
          </button>
        )}
      </p>
    </div>
  );
}
