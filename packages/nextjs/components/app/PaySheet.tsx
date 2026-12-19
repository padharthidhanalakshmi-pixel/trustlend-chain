"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Coin3D } from "./Loaders";
import { inr } from "@/components/lend/ui";
import { announceRefresh } from "@/hooks/useAutoRefresh";
import { type IntentStatus, customer } from "@/lib/api";
import { explorerTxUrl } from "@/lib/utils";
import type { Payment, PaymentMethod } from "@/types/app";
import {
  ArrowLeft,
  Building2,
  Check,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export type PayIntent = {
  kind: "emi" | "prepay" | "topup";
  loanId?: string;
  amount: number;
  /** Lets the customer change the amount (prepay / add money). */
  editable?: boolean;
  max?: number;
  title: string;
  subtitle?: string;
  walletBalance?: number | null;
};

type UiMethod = PaymentMethod | "qr";

const METHODS: { key: UiMethod; label: string; hint: string; icon: typeof Smartphone }[] = [
  { key: "qr", label: "Scan QR (UPI)", hint: "Scan with your phone, approve with your PIN", icon: QrCode },
  { key: "upi", label: "UPI ID", hint: "Pay with any UPI ID", icon: Smartphone },
  { key: "card", label: "Debit / credit card", hint: "Visa, Mastercard, RuPay", icon: CreditCard },
  { key: "netbanking", label: "Net banking", hint: "All major banks", icon: Building2 },
  { key: "wallet", label: "TrustLend balance", hint: "Use money already in your account", icon: Wallet },
];
const BANKS = ["State Bank (sandbox)", "HDFC (sandbox)", "ICICI (sandbox)", "Axis (sandbox)", "Kotak (sandbox)"];

type Step = "method" | "pin" | "qr" | "processing" | "done" | "error";
type Qr = { id: string; url: string; expires_at: string; status: IntentStatus };

export default function PaySheet({
  intent,
  onClose,
  onPaid,
}: {
  intent: PayIntent;
  onClose: () => void;
  onPaid: (p: Payment) => void;
}) {
  const [step, setStep] = useState<Step>("method");
  const [amount, setAmount] = useState(intent.amount);
  const [method, setMethod] = useState<UiMethod>("qr");
  const [qr, setQr] = useState<Qr | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [detail, setDetail] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [stage, setStage] = useState(0);
  const pinRef = useRef<HTMLInputElement>(null);

  const methods = intent.kind === "topup" ? METHODS.filter(m => m.key !== "wallet") : METHODS;
  const walletShort = method === "wallet" && (intent.walletBalance ?? 0) < amount;
  const amountOk = amount > 0 && (!intent.max || amount <= intent.max);

  useEffect(() => {
    if (step === "pin") pinRef.current?.focus();
  }, [step]);

  // Processing stages shown while the server talks to the (sandbox) bank and the blockchain.
  useEffect(() => {
    if (step !== "processing") return;
    setStage(0);
    const t = setInterval(() => setStage(s => Math.min(s + 1, 3)), 3500);
    return () => clearInterval(t);
  }, [step]);

  function finish(p: Payment) {
    setReceipt(p);
    setStep("done");
    onPaid(p);
    announceRefresh();
  }

  const startQr = useCallback(async () => {
    setError(null);
    setQr(null);
    setStep("qr");
    try {
      const r = await customer.qr.create({ kind: intent.kind, loanId: intent.loanId, amount });
      const base = process.env.NEXT_PUBLIC_QR_BASE_URL || window.location.origin;
      setQr({
        id: r.id,
        url: `${base}/pay/approve/${r.id}?t=${encodeURIComponent(r.token)}`,
        expires_at: r.expires_at,
        status: "pending",
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStep("error");
    }
  }, [intent.kind, intent.loanId, amount]);

  // While the QR is on screen, poll until the phone approves it.
  const qrId = qr?.id;
  useEffect(() => {
    if (step !== "qr" || !qrId) return;
    let stop = false;
    const tick = async () => {
      setNow(Date.now());
      try {
        const r = await customer.qr.status(qrId);
        if (stop) return;
        setQr(q => (q ? { ...q, status: r.status } : q));
        if (r.status === "paid" && r.payment) finish(r.payment);
        if (r.status === "failed") {
          setError(r.error ?? "Payment failed.");
          setStep("error");
        }
      } catch {
        // transient: keep polling
      }
    };
    const t = setInterval(tick, 2000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      stop = true;
      clearInterval(t);
      clearInterval(clock);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, qrId]);

  async function submit() {
    setStep("processing");
    setError(null);
    try {
      const p = await customer.pay({
        kind: intent.kind,
        loanId: intent.loanId,
        amount,
        method: method as PaymentMethod,
        detail: method === "wallet" ? undefined : detail,
        pin,
      });
      finish(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPin("");
      setStep(e instanceof Error && /PIN/i.test(e.message) ? "pin" : "error");
    }
  }

  const detailValid =
    method === "wallet" ||
    method === "qr" ||
    (method === "upi" && /^[\w.-]{2,}@[a-z]{2,}$/i.test(detail)) ||
    (method === "card" && detail.replace(/\D/g, "").length === 16) ||
    (method === "netbanking" && detail.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6">
      <div className="max-h-[92vh] w-full max-w-md animate-fade-up overflow-y-auto rounded-t-3xl bg-surface shadow-2xl sm:rounded-3xl">
        {/* header */}
        <div className="flex items-center justify-between border-b border-mist px-5 py-4">
          <div className="flex items-center gap-2">
            {(step === "pin" || step === "qr") && (
              <button onClick={() => setStep("method")} className="rounded-lg p-1 text-ink/50 hover:bg-paper">
                <ArrowLeft className="size-4" />
              </button>
            )}
            <div>
              <p className="text-sm font-extrabold text-navy">{intent.title}</p>
              {intent.subtitle && <p className="text-xs text-ink/50">{intent.subtitle}</p>}
            </div>
          </div>
          {step !== "processing" && (
            <button onClick={onClose} className="rounded-lg p-1.5 text-ink/40 hover:bg-paper" aria-label="Close">
              <X className="size-4" />
            </button>
          )}
        </div>

        {step === "method" && (
          <div className="space-y-5 p-5">
            <div className="rounded-2xl bg-gradient-to-br from-ocean to-steel p-5 text-white">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/70">Amount</p>
              {intent.editable ? (
                <div className="mt-1 flex items-center gap-1 text-3xl font-black">
                  ₹
                  <input
                    className="w-full bg-transparent outline-none placeholder:text-white/50"
                    inputMode="numeric"
                    value={amount ? amount.toLocaleString("en-IN") : ""}
                    onChange={e => setAmount(Number(e.target.value.replace(/\D/g, "")) || 0)}
                    placeholder="0"
                  />
                </div>
              ) : (
                <p className="mt-1 text-3xl font-black">{inr(amount)}</p>
              )}
              {intent.max ? <p className="mt-1 text-xs text-white/70">Up to {inr(intent.max)}</p> : null}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ink/45">Pay using</p>
              {methods.map(m => (
                <button
                  key={m.key}
                  onClick={() => {
                    setMethod(m.key);
                    setDetail(m.key === "netbanking" ? BANKS[0] : "");
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 transition ${
                    method === m.key ? "bg-ocean/10 ring-ocean" : "ring-mist hover:bg-paper"
                  }`}
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-surface text-ocean ring-1 ring-mist">
                    <m.icon className="size-5" />
                  </span>
                  <span className="flex-1">
                    <span className="block text-sm font-bold text-navy">{m.label}</span>
                    <span className="block text-xs text-ink/50">
                      {m.key === "wallet" && intent.walletBalance != null
                        ? `Available ${inr(intent.walletBalance)}`
                        : m.hint}
                    </span>
                  </span>
                  <span
                    className={`grid size-5 place-items-center rounded-full ring-2 ${method === m.key ? "bg-ocean ring-ocean" : "ring-mist"}`}
                  >
                    {method === m.key && <Check className="size-3 text-white" />}
                  </span>
                </button>
              ))}
            </div>

            {method === "upi" && (
              <Field label="UPI ID">
                <input
                  className="field"
                  placeholder="yourname@okbank"
                  value={detail}
                  onChange={e => setDetail(e.target.value.trim())}
                />
              </Field>
            )}
            {method === "card" && (
              <Field label="Card number" hint="Sandbox: use a test number such as 4111 1111 1111 1111">
                <input
                  className="field font-mono tracking-wider"
                  inputMode="numeric"
                  placeholder="4111 1111 1111 1111"
                  value={detail}
                  onChange={e =>
                    setDetail(
                      e.target.value
                        .replace(/\D/g, "")
                        .slice(0, 16)
                        .replace(/(\d{4})(?=\d)/g, "$1 "),
                    )
                  }
                />
              </Field>
            )}
            {method === "netbanking" && (
              <Field label="Bank">
                <select className="field" value={detail} onChange={e => setDetail(e.target.value)}>
                  {BANKS.map(b => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </Field>
            )}
            {walletShort && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Not enough balance. Choose UPI, card or net banking.
              </p>
            )}

            <button
              className="btn-main w-full !py-3.5"
              disabled={!amountOk || !detailValid || walletShort}
              onClick={() => (method === "qr" ? startQr() : setStep("pin"))}
            >
              {method === "qr" ? <QrCode className="size-4" /> : <Lock className="size-4" />}
              {method === "qr" ? "Show QR to pay" : "Continue to pay"} {amountOk ? inr(amount) : ""}
            </button>
            <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink/40">
              <ShieldCheck className="size-3.5" /> Sandbox payment — no real money moves
            </p>
          </div>
        )}

        {step === "pin" && (
          <div className="space-y-5 p-6 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-ocean/10 text-ocean">
              <Lock className="size-6" />
            </span>
            <div>
              <p className="text-lg font-extrabold text-navy">Enter your 4-digit PIN</p>
              <p className="text-sm text-ink/50">
                Paying {inr(amount)} via {METHODS.find(m => m.key === method)?.label}
              </p>
            </div>
            <div className="relative mx-auto w-fit" onClick={() => pinRef.current?.focus()}>
              <div className="flex gap-3">
                {[0, 1, 2, 3].map(i => (
                  <span
                    key={i}
                    className={`grid size-12 place-items-center rounded-xl text-2xl font-black ring-2 ${
                      pin.length === i ? "ring-ocean" : "ring-mist"
                    }`}
                  >
                    {pin[i] ? "•" : ""}
                  </span>
                ))}
              </div>
              <input
                ref={pinRef}
                className="absolute inset-0 opacity-0"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={4}
                value={pin}
                onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                onKeyDown={e => e.key === "Enter" && pin.length === 4 && submit()}
                aria-label="PIN"
              />
            </div>
            {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
            <button className="btn-main w-full !py-3.5" disabled={pin.length !== 4} onClick={submit}>
              Pay {inr(amount)}
            </button>
            <a href="/account" className="block text-sm font-semibold text-ocean hover:underline">
              Forgot PIN?
            </a>
          </div>
        )}

        {step === "qr" && <QrStep qr={qr} amount={amount} now={now} onRegenerate={startQr} />}

        {step === "processing" && (
          <div className="space-y-6 p-8 text-center">
            <Coin3D />
            <p className="text-lg font-extrabold text-navy">Processing your payment…</p>
            <ol className="mx-auto max-w-xs space-y-2 text-left text-sm">
              {[
                "Verifying PIN",
                method === "wallet" ? "Reserving your TrustLend balance" : "Collecting from your bank (sandbox)",
                intent.kind === "topup" ? "Crediting your account" : "Smart contract recording repayment",
                "Generating receipt",
              ].map((s, i) => (
                <li key={s} className={`flex items-center gap-2 ${i <= stage ? "text-ink" : "text-ink/35"}`}>
                  {i < stage ? (
                    <Check className="size-4 text-emerald-500" />
                  ) : i === stage ? (
                    <Loader2 className="size-4 animate-spin text-ocean" />
                  ) : (
                    <span className="size-4 rounded-full ring-1 ring-mist" />
                  )}
                  {s}
                </li>
              ))}
            </ol>
            <p className="text-xs text-ink/40">Please don&apos;t close this window.</p>
          </div>
        )}

        {step === "done" && receipt && <Receipt p={receipt} onClose={onClose} />}

        {step === "error" && (
          <div className="space-y-4 p-8 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-red-50 text-red-600">
              <X className="size-7" />
            </span>
            <p className="text-lg font-extrabold text-navy">Payment failed</p>
            <p className="text-sm text-ink/60">{error}</p>
            <p className="text-xs text-ink/40">No money was taken.</p>
            <div className="flex gap-2">
              <button className="btn-line flex-1" onClick={onClose}>
                Close
              </button>
              <button className="btn-main flex-1" onClick={() => setStep("method")}>
                Try again
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function QrStep({
  qr,
  amount,
  now,
  onRegenerate,
}: {
  qr: Qr | null;
  amount: number;
  now: number;
  onRegenerate: () => void;
}) {
  if (!qr)
    return (
      <div className="grid place-items-center p-16 text-ink/40">
        <Loader2 className="size-7 animate-spin" />
      </div>
    );
  const left = Math.max(0, Math.floor((new Date(qr.expires_at).getTime() - now) / 1000));
  const expired = qr.status === "expired" || (qr.status === "pending" && left === 0);
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(qr.url);
  return (
    <div className="space-y-5 p-6 text-center">
      <div>
        <p className="text-lg font-extrabold text-navy">Scan to pay {inr(amount)}</p>
        <p className="text-sm text-ink/50">Open your phone camera, scan, and enter your 4-digit PIN.</p>
      </div>
      <div className="relative mx-auto w-fit rounded-3xl bg-white p-4 shadow-[0_10px_40px_rgb(0_0_0/0.12)] ring-1 ring-mist">
        <QRCodeSVG value={qr.url} size={208} level="M" marginSize={0} className={expired ? "opacity-15" : ""} />
        {qr.status === "processing" && (
          <div className="absolute inset-0 grid place-items-center rounded-3xl bg-surface/95">
            <div className="space-y-2">
              <Coin3D size={56} />
              <p className="text-sm font-bold text-navy">Approved on phone</p>
              <p className="text-xs text-ink/50">Recording on the blockchain…</p>
            </div>
          </div>
        )}
        {expired && (
          <button onClick={onRegenerate} className="absolute inset-0 grid place-items-center">
            <span className="btn-main !py-2 text-sm">
              <RefreshCw className="size-4" /> New QR
            </span>
          </button>
        )}
      </div>
      {qr.status === "pending" && !expired && (
        <p className="flex items-center justify-center gap-2 text-xs font-semibold text-ink/50">
          <span className="size-2 animate-pulse rounded-full bg-emerald-500" /> Waiting for approval · expires in{" "}
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </p>
      )}
      {local && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-left text-[11px] text-amber-800">
          This page is on localhost, which your phone can&apos;t reach. Use the live site, or open this app via your
          computer&apos;s Wi-Fi IP. You can also{" "}
          <a href={qr.url} target="_blank" rel="noreferrer" className="font-bold underline">
            open the approval page here
          </a>
          .
        </p>
      )}
      <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink/40">
        <ShieldCheck className="size-3.5" /> One-time signed link · sandbox UPI, no real money moves
      </p>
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

const KIND_LABEL: Record<Payment["kind"], string> = {
  emi: "EMI payment",
  prepay: "Loan prepayment",
  topup: "Money added",
  disbursal: "Loan credited",
  payout: "Payout",
};

export function Receipt({ p, onClose }: { p: Payment; onClose?: () => void }) {
  const rows: [string, string][] = [
    ["Transaction ID", p.ref],
    ["Type", KIND_LABEL[p.kind]],
    ...(p.loan?.ref ? ([["Loan", p.loan.ref]] as [string, string][]) : []),
    ["Paid via", `${p.method.toUpperCase()} · ${p.method_detail ?? ""}`],
    ["Date", new Date(p.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })],
    ["Status", "Successful"],
  ];
  function download() {
    const text = [
      "TrustLend — payment receipt (sandbox)",
      "",
      `Amount: ₹${Number(p.amount).toLocaleString("en-IN")}`,
      ...rows.map(([k, v]) => `${k}: ${v}`),
      ...(p.tx_hash ? [`Blockchain tx: ${p.tx_hash}`] : []),
      "",
      "Demonstration platform: no real money was transferred.",
    ].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `receipt-${p.ref}.txt`;
    a.click();
  }
  return (
    <div className="space-y-5 p-6">
      <div className="text-center">
        <span className="mx-auto grid size-16 animate-fade-up place-items-center rounded-full bg-emerald-500 text-white shadow-[0_10px_30px_rgb(16_185_129/0.35)]">
          <Check className="size-8" strokeWidth={3} />
        </span>
        <p className="mt-4 text-sm font-semibold text-ink/55">
          {p.direction === "in" ? "Received" : p.kind === "emi" ? "EMI paid successfully" : "Paid successfully"}
        </p>
        <p className="text-4xl font-black text-navy">{inr(p.amount)}</p>
      </div>
      <dl className="divide-y divide-mist rounded-2xl bg-paper px-4 text-sm ring-1 ring-mist">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-2.5">
            <dt className="text-ink/50">{k}</dt>
            <dd className="text-right font-semibold text-navy">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2">
        <button className="btn-line flex-1 !py-2.5 text-sm" onClick={download}>
          <Download className="size-4" /> Receipt
        </button>
        {p.tx_hash && (
          <a
            className="btn-line flex-1 !py-2.5 text-sm"
            href={explorerTxUrl(p.tx_hash) ?? undefined}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink className="size-4" /> On blockchain
          </a>
        )}
      </div>
      {onClose && (
        <button className="btn-main w-full !py-3" onClick={onClose}>
          Done
        </button>
      )}
    </div>
  );
}
