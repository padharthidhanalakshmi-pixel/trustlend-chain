"use client";

import { useCallback, useEffect, useState } from "react";
import { Coin3D } from "./Loaders";
import Logo from "@/components/Logo";
import { inr } from "@/components/lend/ui";
import { type PhoneIntent, customer } from "@/lib/api";
import { Check, Delete, Loader2, Lock, ShieldCheck, X } from "lucide-react";

const KIND: Record<PhoneIntent["kind"], string> = {
  emi: "EMI payment",
  prepay: "Loan prepayment",
  topup: "Add money",
};

/** Phone screen opened from the checkout QR: shows the amount, takes the 4-digit PIN, confirms. */
export default function PhoneApprove({ id, token }: { id: string; token: string }) {
  const [info, setInfo] = useState<PhoneIntent | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(
    () =>
      customer.qr
        .phone(id, token)
        .then(setInfo)
        .catch(e => setError(e instanceof Error ? e.message : String(e))),
    [id, token],
  );
  useEffect(() => {
    load();
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [load]);

  async function approve(code: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await customer.qr.approve(id, token, code);
      setDone(r.ref ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPin("");
      load();
    } finally {
      setBusy(false);
    }
  }

  function press(k: string) {
    if (busy) return;
    if (k === "del") return setPin(p => p.slice(0, -1));
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) approve(next);
  }

  const left = info ? Math.max(0, Math.floor((new Date(info.expires_at).getTime() - now) / 1000)) : 0;
  const closed = info && (info.status !== "pending" || left === 0);

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col bg-surface px-5 pb-8 pt-6">
      <div className="flex items-center justify-between">
        <Logo />
        <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
          <ShieldCheck className="size-3.5" /> Secure
        </span>
      </div>

      {!info && !error && (
        <div className="grid flex-1 place-items-center text-ink/40">
          <Loader2 className="size-7 animate-spin" />
        </div>
      )}
      {!info && error && <Message bad title="Link not valid" text={error} />}

      {info && (done !== null || info.status === "paid") && (
        <Message
          title={info.kind === "emi" ? "EMI paid successfully" : "Payment successful"}
          text={`${inr(info.amount)}${info.loan_ref ? ` paid on ${info.loan_ref}` : " added"}. ${done ? `Receipt ${done}. ` : ""}You can close this page — your TrustLend screen has updated.`}
        />
      )}

      {info && done === null && info.status !== "paid" && closed && !busy && (
        <Message
          bad
          title={
            info.status === "processing"
              ? "Already approved"
              : info.status === "failed"
                ? "Payment failed"
                : "QR expired"
          }
          text={
            info.status === "processing"
              ? "This payment is being processed. Check your TrustLend screen."
              : info.error || "Generate a new QR code on the TrustLend website and scan again."
          }
        />
      )}

      {info && done === null && (!closed || busy) && (
        <>
          <div className="mt-8 text-center">
            <p className="text-sm font-semibold text-ink/50">
              {KIND[info.kind]}
              {info.loan_ref ? ` · ${info.loan_ref}` : ""}
            </p>
            <p className="mt-1 text-5xl font-black text-navy">{inr(info.amount)}</p>
            <p className="mt-2 text-sm text-ink/50">
              Paying to <b className="text-navy">TrustLend</b> · from {info.payer}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-ink/35">
              Expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
            </p>
          </div>

          <div className="mt-8 text-center">
            <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-navy">
              <Lock className="size-4" /> Enter your 4-digit TrustLend PIN
            </p>
            <div className="mt-4 flex justify-center gap-3">
              {[0, 1, 2, 3].map(i => (
                <span
                  key={i}
                  className={`size-4 rounded-full transition ${i < pin.length ? "bg-ocean shadow-[0_0_10px_#f2a65a]" : "ring-2 ring-mist"}`}
                />
              ))}
            </div>
            <p className="mt-3 h-5 text-sm font-semibold text-red-600">{error}</p>
          </div>

          {busy ? (
            <div className="mt-6 flex flex-1 flex-col items-center justify-center gap-3 text-center">
              <Coin3D />
              <p className="font-bold text-navy">Processing payment…</p>
              <p className="text-xs text-ink/45">Smart contract is recording your repayment. Keep this page open.</p>
            </div>
          ) : (
            <div className="mt-auto grid grid-cols-3 gap-3 pt-6">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
                k ? (
                  <button
                    key={i}
                    onClick={() => press(k)}
                    className="grid h-16 place-items-center rounded-2xl bg-paper text-2xl font-bold text-navy transition active:scale-95 active:bg-mist"
                    aria-label={k === "del" ? "Delete" : k}
                  >
                    {k === "del" ? <Delete className="size-6" /> : k}
                  </button>
                ) : (
                  <span key={i} />
                ),
              )}
            </div>
          )}
          <p className="mt-4 text-center text-[11px] text-ink/40">Sandbox UPI · no real money moves</p>
        </>
      )}
    </div>
  );
}

function Message({ title, text, bad }: { title: string; text: string; bad?: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      <span
        className={`grid size-20 animate-fade-up place-items-center rounded-full text-white ${bad ? "bg-rose-500" : "bg-emerald-500 shadow-[0_10px_30px_rgb(16_185_129/0.35)]"}`}
      >
        {bad ? <X className="size-10" strokeWidth={3} /> : <Check className="size-10" strokeWidth={3} />}
      </span>
      <p className="text-2xl font-black text-navy">{title}</p>
      <p className="text-sm text-ink/55">{text}</p>
    </div>
  );
}
