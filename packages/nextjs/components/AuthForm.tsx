"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import GoogleButton, { OrDivider } from "@/components/GoogleButton";
import { createClient } from "@/lib/supabase";
import { Check, Eye, EyeOff, Loader2, RefreshCw, ShieldCheck } from "lucide-react";

type Captcha =
  | { kind?: undefined; image: string; token: string }
  | { kind: "picture"; label: string; tiles: string[]; token: string };
type Who = "customer" | "staff";

/** Email + password login. (Signup lives in SignupForm, with email OTP verification.) */
export default function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));
  // Customers solve a picture captcha; staff (lender / admin / auditor) the digits captcha, then their authenticator.
  const [who, setWho] = useState<Who>("customer");
  const [captcha, setCaptcha] = useState<Captcha | null>(null);
  const [answer, setAnswer] = useState("");
  const [picks, setPicks] = useState<number[]>([]);
  // Step 2 for staff accounts: the 6-digit code from Microsoft Authenticator.
  const [step, setStep] = useState<"password" | "code">(params.get("step") === "code" ? "code" : "password");
  const [code, setCode] = useState("");

  const newCaptcha = useCallback(async () => {
    setAnswer("");
    setPicks([]);
    setCaptcha(null);
    const res = await fetch(`/api/auth/captcha${who === "customer" ? "?kind=picture" : ""}`, { cache: "no-store" });
    if (res.ok) setCaptcha(await res.json());
  }, [who]);

  useEffect(() => {
    newCaptcha();
  }, [newCaptcha]);

  const toggle = (i: number) => setPicks(p => (p.includes(i) ? p.filter(x => x !== i) : [...p, i]));

  async function onSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        who === "customer"
          ? { email, password, picks, token: captcha?.token }
          : { email, password, captcha: answer, token: captcha?.token },
      ),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setLoading(false);
      newCaptcha();
      return setError(body.error ?? "Login failed. Please try again.");
    }
    const body = await res.json().catch(() => ({}));
    if (body.mfa) {
      setLoading(false);
      return setStep("code");
    }
    router.push(next);
    router.refresh();
  }

  async function onCode(e: React.SyntheticEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/mfa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setLoading(false);
      setCode("");
      return setError(body.error ?? "That code didn't work.");
    }
    router.push(next);
    router.refresh();
  }

  async function restart() {
    await createClient().auth.signOut();
    setStep("password");
    setCode("");
    setError(null);
    newCaptcha();
  }

  if (step === "code")
    return (
      <div className="w-full max-w-sm animate-fade-up">
        <span className="grid size-14 place-items-center rounded-2xl bg-ocean/10 text-ocean">
          <ShieldCheck className="size-7" />
        </span>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-navy">Two-step verification</h1>
        <p className="mt-2 text-ink/55">
          Open <b className="text-navy">Microsoft Authenticator</b> on your phone and enter the 6-digit code shown for{" "}
          <b className="text-navy">TrustLend</b>.
        </p>
        <form onSubmit={onCode} className="mt-8 space-y-4">
          <input
            className="field text-center text-3xl font-black tracking-[0.5em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            placeholder="••••••"
            value={code}
            onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            aria-label="Authenticator code"
          />
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}
          <button className="btn-main w-full !py-3" disabled={loading || code.length !== 6}>
            {loading && <Loader2 className="size-4 animate-spin" />} Verify and continue
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-ink/45">The code changes every 30 seconds.</p>
        <button onClick={restart} className="mt-6 w-full text-center text-sm font-bold text-ocean hover:underline">
          Use a different account
        </button>
      </div>
    );

  return (
    <div className="w-full max-w-sm animate-fade-up">
      <h1 className="text-3xl font-extrabold tracking-tight text-navy">Welcome back</h1>
      <p className="mt-2 text-ink/55">Log in to continue to your dashboard.</p>

      <div className="mt-8">
        <GoogleButton next={next} />
      </div>
      <OrDivider text="or log in with email" />

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-paper p-1 ring-1 ring-mist" role="tablist">
        {(["customer", "staff"] as const).map(w => (
          <button
            key={w}
            type="button"
            role="tab"
            aria-selected={who === w}
            onClick={() => {
              setWho(w);
              setError(null);
            }}
            className={`rounded-lg py-2 text-sm font-bold transition ${who === w ? "bg-white text-navy shadow-sm" : "text-ink/50 hover:text-navy"}`}
          >
            {w === "customer" ? "Customer" : "Staff"}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="space-y-4">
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
        <label className="block space-y-1.5">
          <span className="flex items-center justify-between">
            <span className="text-sm font-semibold text-navy">Password</span>
            <Link href="/forgot-password" className="text-xs font-bold text-ocean hover:underline">
              Forgot password?
            </Link>
          </span>
          <div className="relative">
            <input
              className="field !pr-10"
              type={showPw ? "text" : "password"}
              autoComplete="current-password"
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

        {who === "customer" ? (
          <div className="space-y-1.5">
            <span className="flex items-center justify-between">
              <span className="text-sm font-semibold text-navy">
                {captcha?.kind === "picture" ? (
                  <>
                    Tap every picture of a <b className="text-ocean">{captcha.label}</b>
                  </>
                ) : (
                  "Loading pictures…"
                )}
              </span>
              <button
                type="button"
                onClick={newCaptcha}
                className="btn-line !p-2"
                aria-label="New pictures"
                title="New pictures"
              >
                <RefreshCw className="size-3.5" />
              </button>
            </span>
            <div className="grid w-fit grid-cols-3 gap-1.5">
              {captcha?.kind === "picture"
                ? captcha.tiles.map((src, i) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => toggle(i)}
                      aria-pressed={picks.includes(i)}
                      aria-label={`Picture ${i + 1}`}
                      className={`relative size-[84px] overflow-hidden rounded-xl ring-2 transition ${picks.includes(i) ? "scale-95 ring-ocean" : "ring-mist hover:ring-ocean/40"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" width={84} height={84} draggable={false} />
                      {picks.includes(i) && (
                        <span className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-ocean text-white">
                          <Check className="size-3.5" />
                        </span>
                      )}
                    </button>
                  ))
                : Array.from({ length: 9 }, (_, i) => (
                    <div key={i} className="size-[84px] animate-pulse rounded-xl bg-paper ring-1 ring-mist" />
                  ))}
            </div>
          </div>
        ) : (
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold text-navy">Type the digits you see</span>
            <div className="flex items-center gap-2">
              <div className="h-[60px] w-[180px] shrink-0 overflow-hidden rounded-xl ring-1 ring-mist">
                {captcha && !captcha.kind ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={captcha.image} alt="Captcha: five digits" width={180} height={60} draggable={false} />
                ) : (
                  <div className="flex size-full items-center justify-center bg-paper">
                    <Loader2 className="size-4 animate-spin text-ink/40" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={newCaptcha}
                className="btn-line !p-2.5"
                aria-label="New captcha"
                title="New captcha"
              >
                <RefreshCw className="size-4" />
              </button>
            </div>
            <input
              className="field tracking-[0.4em]"
              inputMode="numeric"
              pattern="[0-9]{5}"
              maxLength={5}
              placeholder="•••••"
              autoComplete="off"
              value={answer}
              onChange={e => setAnswer(e.target.value.replace(/\D/g, ""))}
              required
            />
          </label>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}

        <button className="btn-main w-full !py-3" disabled={loading || (who === "customer" && picks.length === 0)}>
          {loading && <Loader2 className="size-4 animate-spin" />} Log in
        </button>
      </form>

      <p className="mt-8 text-center text-sm text-ink/55">
        Don&apos;t have an account?{" "}
        <Link href="/signup" className="font-bold text-ocean hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}
