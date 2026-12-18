"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import GoogleButton, { OrDivider } from "@/components/GoogleButton";
import { createClient } from "@/lib/supabase";
import { Eye, EyeOff, Loader2 } from "lucide-react";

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

  async function onSubmit(e: React.SyntheticEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) {
      setLoading(false);
      return setError(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message);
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

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 ring-1 ring-red-100">{error}</p>}

        <button className="btn-main w-full !py-3" disabled={loading}>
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
