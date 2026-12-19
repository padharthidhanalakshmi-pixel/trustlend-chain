"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import CaptchaBox from "@/components/CaptchaBox";
import GoogleButton, { OrDivider } from "@/components/GoogleButton";
import OtpInput from "@/components/OtpInput";
import { api } from "@/lib/api";
import { ArrowLeft, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";

type Step = "details" | "verify";

export default function SignupForm() {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/dashboard";
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [pass, setPass] = useState<string | null>(null); // captcha pass, needed for "Sign up with Google"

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
      const r = await api.auth.signupStart({ name, email, password });
      setStep("verify");
      setCode("");
      setCooldown(r.resendInSec);
      setInfo(step === "verify" ? "A new code is on its way." : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  async function verify(value = code) {
    if (value.length !== 6) return setError("Enter the 6-digit code.");
    setLoading(true);
    setError(null);
    try {
      await api.auth.signupVerify({ name, email, password, code: value });
      router.push(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setLoading(false);
    }
  }

  if (step === "verify") {
    return (
      <div className="w-full max-w-sm animate-fade-up">
        <button
          onClick={() => {
            setStep("details");
            setError(null);
          }}
          className="mb-6 flex items-center gap-1.5 text-sm font-semibold text-ink/50 hover:text-navy"
        >
          <ArrowLeft className="size-4" /> Back
        </button>
        <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-ice/60 to-mist/40 text-ocean ring-1 ring-mist">
          <MailCheck className="size-6" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-navy">Check your email</h1>
        <p className="mt-2 text-ink/55">
          We sent a 6-digit code to <span className="font-semibold text-navy">{email}</span>. Enter it below to verify
          your account.
        </p>

        <form
          onSubmit={e => {
            e.preventDefault();
            verify();
          }}
          className="mt-8 space-y-5"
        >
          <OtpInput
            value={code}
            onChange={v => {
              setCode(v);
              setError(null);
            }}
            onComplete={verify}
            disabled={loading}
            invalid={!!error}
          />

          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}
          {info && !error && (
            <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 ring-1 ring-emerald-100">
              {info}
            </p>
          )}

          <button className="btn-main w-full !py-3" disabled={loading || code.length !== 6}>
            {loading && <Loader2 className="size-4 animate-spin" />} Verify & create account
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

  const strength = scorePassword(password);

  return (
    <div className="w-full max-w-sm animate-fade-up">
      <h1 className="text-3xl font-extrabold tracking-tight text-navy">Create your account</h1>
      <p className="mt-2 text-ink/55">
        Open your TrustLend account in a minute. Lender and staff access is granted by an admin. Demo identities only.
      </p>

      <div className="mt-8 space-y-3">
        <CaptchaBox kind="picture" onPass={setPass} />
        <GoogleButton next={next} label="Sign up with Google" pass={pass} />
      </div>
      <OrDivider text="or sign up with email" />

      <form
        onSubmit={e => {
          e.preventDefault();
          sendCode();
        }}
        className="space-y-4"
      >
        <Field label="Full name">
          <input className="field" value={name} onChange={e => setName(e.target.value)} autoComplete="name" required />
        </Field>
        <Field label="Email">
          <input
            className="field"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
        </Field>
        <Field label="Password">
          <div className="relative">
            <input
              className="field !pr-10"
              type={showPw ? "text" : "password"}
              minLength={8}
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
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
          {password && (
            <div className="flex items-center gap-2 pt-1">
              <div className="flex flex-1 gap-1">
                {[0, 1, 2, 3].map(i => (
                  <span
                    key={i}
                    className={`h-1 flex-1 rounded-full ${i < strength.score ? strength.color : "bg-mist/60"}`}
                  />
                ))}
              </div>
              <span className="text-xs font-semibold text-ink/50">{strength.label}</span>
            </div>
          )}
        </Field>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}

        <button className="btn-main w-full !py-3" disabled={loading}>
          {loading && <Loader2 className="size-4 animate-spin" />} Continue
        </button>
        <p className="text-center text-xs text-ink/40">We&apos;ll email you a code to verify your address.</p>
      </form>

      <p className="mt-8 text-center text-sm text-ink/55">
        Already have an account?{" "}
        <Link href="/login" className="font-bold text-ocean hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}

function scorePassword(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  const levels = [
    { label: "Too short", color: "bg-red-400" },
    { label: "Weak", color: "bg-red-400" },
    { label: "Fair", color: "bg-amber-400" },
    { label: "Good", color: "bg-steel" },
    { label: "Strong", color: "bg-emerald-500" },
  ];
  return { score: pw.length < 8 ? 0 : Math.max(score, 1), ...levels[pw.length < 8 ? 0 : Math.max(score, 1)] };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold text-navy">{label}</span>
      {children}
    </label>
  );
}
