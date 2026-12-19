"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, ShieldCheck } from "lucide-react";

type Challenge =
  | { kind: "picture"; label: string; tiles: string[]; token: string }
  | { kind?: undefined; image: string; token: string };

type Props = {
  /** picture: tap-the-pictures (customers) · digits: type the digits (staff) */
  kind: "picture" | "digits";
  onPass: (pass: string | null) => void;
};

/**
 * "I'm not a robot" box. Ticking it opens a challenge; solving it on the server returns a 2-minute pass,
 * which the login form sends instead of the answer. The correct answer never reaches the browser.
 */
export default function CaptchaBox({ kind, onPass }: Props) {
  const [state, setState] = useState<"idle" | "open" | "checking" | "passed">("idle");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [digits, setDigits] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState(0);

  const load = useCallback(async () => {
    setChallenge(null);
    setPicks([]);
    setDigits("");
    const res = await fetch(`/api/auth/captcha${kind === "picture" ? "?kind=picture" : ""}`, { cache: "no-store" });
    if (res.ok) setChallenge(await res.json());
  }, [kind]);

  // The pass lasts 2 minutes; after that the box un-ticks itself.
  useEffect(() => {
    if (state !== "passed") return;
    const t = setTimeout(
      () => {
        setState("idle");
        setError("Verification expired. Check the box again.");
        onPass(null);
      },
      Math.max(0, expiresAt - Date.now() - 5000),
    );
    return () => clearTimeout(t);
  }, [state, expiresAt, onPass]);

  function open() {
    if (state !== "idle") return;
    setError(null);
    setState("open");
    load();
  }

  async function verify() {
    if (!challenge) return;
    setState("checking");
    setError(null);
    const res = await fetch("/api/auth/captcha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        challenge.kind === "picture" ? { token: challenge.token, picks } : { token: challenge.token, answer: digits },
      ),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setState("open");
      setError(body.error ?? "Please try again.");
      return load();
    }
    setExpiresAt(body.expiresAt);
    setState("passed");
    onPass(body.pass);
  }

  const toggle = (i: number) => setPicks(p => (p.includes(i) ? p.filter(x => x !== i) : [...p, i]));
  const ready = challenge?.kind === "picture" ? picks.length > 0 : digits.length === 5;

  return (
    <div className="space-y-2">
      {/* the checkbox row */}
      <div className="flex items-center justify-between rounded-xl bg-surface px-3.5 py-3 ring-1 ring-mist">
        <button
          type="button"
          onClick={open}
          disabled={state !== "idle"}
          className="flex items-center gap-3 text-left"
          aria-label="I'm not a robot"
          aria-checked={state === "passed"}
          role="checkbox"
        >
          <span
            className={`grid size-7 place-items-center rounded-md ring-2 transition ${
              state === "passed"
                ? "bg-glow/15 ring-glow"
                : state === "idle"
                  ? "bg-paper ring-ink/30 hover:ring-ocean"
                  : "ring-ocean"
            }`}
          >
            {state === "passed" ? (
              <Check className="size-5 text-glow" strokeWidth={3} />
            ) : state !== "idle" ? (
              <Loader2 className="size-4 animate-spin text-ocean" />
            ) : null}
          </span>
          <span className="text-sm font-semibold text-navy">
            {state === "passed" ? "Verified, you're human" : "I'm not a robot"}
          </span>
        </button>
        <span className="flex flex-col items-center text-[9px] leading-tight text-ink/45">
          <ShieldCheck className="size-5 text-ocean" />
          TrustLend Shield
        </span>
      </div>

      {error && state === "idle" && <p className="text-xs font-semibold text-error">{error}</p>}

      {/* the challenge panel */}
      {(state === "open" || state === "checking") && (
        <div className="overflow-hidden rounded-xl bg-surface shadow-2xl ring-1 ring-mist animate-fade-up">
          <div className="bg-ocean px-4 py-3 text-space">
            {challenge?.kind === "picture" ? (
              <>
                <p className="text-xs font-semibold opacity-80">Select all images with</p>
                <p className="text-2xl font-black capitalize leading-tight">{challenge.label}</p>
                <p className="text-xs font-semibold opacity-80">Then click Verify</p>
              </>
            ) : challenge ? (
              <>
                <p className="text-xs font-semibold opacity-80">Type the</p>
                <p className="text-2xl font-black leading-tight">5 digits</p>
                <p className="text-xs font-semibold opacity-80">you see in the picture</p>
              </>
            ) : (
              <p className="py-3 text-sm font-bold">Loading challenge…</p>
            )}
          </div>

          <div className="p-2">
            {kind === "picture" ? (
              <div className="grid grid-cols-3 gap-1">
                {challenge?.kind === "picture"
                  ? challenge.tiles.map((src, i) => {
                      const on = picks.includes(i);
                      return (
                        <button
                          key={src}
                          type="button"
                          onClick={() => toggle(i)}
                          aria-pressed={on}
                          aria-label={`Image ${i + 1}`}
                          className="relative aspect-square overflow-hidden bg-space"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt=""
                            draggable={false}
                            className={`size-full transition-transform duration-150 ${on ? "scale-[0.82]" : ""}`}
                          />
                          {on && (
                            <span className="absolute left-1 top-1 grid size-6 place-items-center rounded-full bg-ocean text-space shadow">
                              <Check className="size-4" strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })
                  : Array.from({ length: 9 }, (_, i) => (
                      <div key={i} className="aspect-square animate-pulse bg-paper" />
                    ))}
              </div>
            ) : (
              <div className="space-y-2 p-1">
                <div className="grid h-[60px] place-items-center overflow-hidden rounded-lg bg-space">
                  {challenge && !challenge.kind ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={challenge.image} alt="Five digits" width={180} height={60} draggable={false} />
                  ) : (
                    <Loader2 className="size-4 animate-spin text-ink/40" />
                  )}
                </div>
                <input
                  className="field text-center tracking-[0.5em]"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="•••••"
                  autoComplete="off"
                  aria-label="Digits"
                  value={digits}
                  onChange={e => setDigits(e.target.value.replace(/\D/g, ""))}
                  onKeyDown={e => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (ready) verify();
                    }
                  }}
                />
              </div>
            )}
          </div>

          {error && <p className="px-3 pb-1 text-xs font-semibold text-error">{error}</p>}

          <div className="flex items-center justify-between border-t border-mist px-3 py-2">
            <button
              type="button"
              onClick={load}
              className="rounded-full p-2 text-ink/60 hover:bg-paper hover:text-navy"
              aria-label="New challenge"
              title="New challenge"
            >
              <RefreshCw className="size-4" />
            </button>
            <button
              type="button"
              onClick={verify}
              disabled={!ready || state === "checking"}
              className="btn-main !px-6 !py-2 text-sm disabled:opacity-40"
            >
              {state === "checking" && <Loader2 className="size-4 animate-spin" />} Verify
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
