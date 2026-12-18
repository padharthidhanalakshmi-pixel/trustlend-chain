"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import GoogleButton, { OrDivider } from "@/components/GoogleButton";
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from "@/lib/config";
import { Eye, EyeOff, Loader2, RefreshCw } from "lucide-react";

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
  const [captcha, setCaptcha] = useState<{ image: string; token: string } | null>(null);
  const [answer, setAnswer] = useState("");

  const newCaptcha = useCallback(async () => {
    setAnswer("");
    const res = await fetch("/api/auth/captcha", { cache: "no-store" });
    if (res.ok) setCaptcha(await res.json());
  }, []);

  useEffect(() => {
    newCaptcha();
  }, [newCaptcha]);

  async function onSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, captcha: answer, token: captcha?.token }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setLoading(false);
      newCaptcha();
      return setError(body.error ?? "Login failed. Please try again.");
    }
    router.push(next);
    router.refresh();
  }

  return (
    <div className="w-full max-w-sm animate-fade-up">
      <h1 className="text-3xl font-extrabold tracking-tight text-navy">Welcome back</h1>
      <p className="mt-2 text-ink/55">Log in to continue to your dashboard.</p>

      <div className="mt-8">
        <GoogleButton next={next} />
      </div>
      <OrDivider text="or log in with email" />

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

        <label className="block space-y-1.5">
          <span className="text-sm font-semibold text-navy">Type the digits you see</span>
          <div className="flex items-center gap-2">
            <div className="h-[60px] w-[180px] shrink-0 overflow-hidden rounded-xl ring-1 ring-mist">
              {captcha ? (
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

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}

        <button className="btn-main w-full !py-3" disabled={loading}>
          {loading && <Loader2 className="size-4 animate-spin" />} Log in
        </button>
      </form>

      <div className="mt-6 rounded-2xl bg-paper p-4 ring-1 ring-mist">
        <p className="text-xs font-bold uppercase tracking-wider text-ink/50">Demo accounts — click to fill</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {DEMO_ACCOUNTS.map(a => (
            <button
              key={a.email}
              type="button"
              className="btn-line !py-2 text-xs"
              onClick={() => {
                setEmail(a.email);
                setPassword(DEMO_PASSWORD);
                setError(null);
              }}
            >
              {a.role}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-ink/45">
          Password <span className="font-mono font-semibold">{DEMO_PASSWORD}</span> · then type the captcha digits
        </p>
      </div>

      <p className="mt-8 text-center text-sm text-ink/55">
        Don&apos;t have an account?{" "}
        <Link href="/signup" className="font-bold text-ocean hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}
