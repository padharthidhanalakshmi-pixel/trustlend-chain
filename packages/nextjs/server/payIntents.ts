import { HttpError } from "./http";
import { checkPin, mac } from "./kyc";
import { getLoan } from "./loans";
import { pay } from "./payments";
import { createAdminClient } from "./supabaseAdmin";
import type { Payment, Profile } from "@/types/app";
import { timingSafeEqual } from "node:crypto";
import "server-only";

/**
 * Scan-to-pay (UPI-QR style, sandbox):
 * the website shows a QR holding a one-time link → the customer opens it on their phone →
 * enters the payment PIN they set during KYC → the payment runs → the website, polling, shows the receipt.
 * The link carries an HMAC token, so it can't be guessed, and expires after 5 minutes.
 */

const db = () => createAdminClient();
const MAX_PIN_TRIES = 5;

export type IntentKind = "emi" | "prepay" | "topup";
type IntentRow = {
  id: string;
  user_id: string;
  loan_id: string | null;
  kind: IntentKind;
  amount: number;
  status: "pending" | "processing" | "paid" | "failed" | "expired";
  error: string | null;
  payment_id: string | null;
  attempts: number;
  expires_at: string;
};

const tokenFor = (id: string) => mac("pay-intent", id, "qr");

function checkToken(id: string, token: unknown) {
  const a = Buffer.from(tokenFor(id));
  const b = Buffer.from(String(token ?? ""));
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(404, "This payment link is not valid.");
}

async function load(id: string) {
  const { data } = await db().from("payment_intents").select("*").eq("id", id).maybeSingle();
  if (!data) throw new HttpError(404, "Payment request not found.");
  const row = data as IntentRow;
  if (row.status === "pending" && new Date(row.expires_at).getTime() < Date.now()) {
    await db().from("payment_intents").update({ status: "expired" }).eq("id", id).eq("status", "pending");
    row.status = "expired";
  }
  return row;
}

export async function createIntent(profile: Profile, input: { kind: IntentKind; loanId?: string; amount: number }) {
  if (!profile.pin_hash) throw new HttpError(400, "Complete verification and set a payment PIN first.");
  const amount = Math.round(Number(input.amount));
  if (!(amount >= 1)) throw new HttpError(400, "Enter an amount.");
  if (!["emi", "prepay", "topup"].includes(input.kind)) throw new HttpError(400, "Unknown payment type.");
  let loanId: string | null = null;
  if (input.kind !== "topup") {
    const loan = await getLoan(String(input.loanId ?? ""));
    if (loan.borrower_id !== profile.id) throw new HttpError(404, "Loan not found.");
    if (loan.status !== "disbursed") throw new HttpError(409, "This loan has no payment due.");
    if (amount > Number(loan.total_due) - Number(loan.repaid)) throw new HttpError(400, "That is more than you owe.");
    loanId = loan.id;
  }
  // one live QR per customer: older pending ones are cancelled
  await db().from("payment_intents").update({ status: "expired" }).eq("user_id", profile.id).eq("status", "pending");
  const { data, error } = await db()
    .from("payment_intents")
    .insert({ user_id: profile.id, loan_id: loanId, kind: input.kind, amount })
    .select("id, expires_at")
    .single();
  if (error) throw error;
  return { id: data.id as string, token: tokenFor(data.id), expires_at: data.expires_at as string };
}

/** Status for the customer's own screen (polled while the QR is shown). */
export async function intentStatus(profile: Profile, id: string) {
  const row = await load(id);
  if (row.user_id !== profile.id) throw new HttpError(404, "Payment request not found.");
  let payment: Payment | null = null;
  if (row.payment_id) {
    const { data } = await db().from("payments").select("*, loan:loans(ref)").eq("id", row.payment_id).single();
    payment = data as Payment;
  }
  return { status: row.status, error: row.error, expires_at: row.expires_at, payment };
}

/** What the phone shows before asking for the PIN. Token-gated, no login needed. */
export async function intentForPhone(id: string, token: unknown) {
  checkToken(id, token);
  const row = await load(id);
  const [{ data: user }, loan] = await Promise.all([
    db().from("profiles").select("full_name").eq("id", row.user_id).single(),
    row.loan_id ? getLoan(row.loan_id) : Promise.resolve(null),
  ]);
  const first = (user?.full_name ?? "Customer").split(" ")[0];
  return {
    status: row.status,
    error: row.error,
    kind: row.kind,
    amount: Number(row.amount),
    loan_ref: loan?.ref ?? null,
    payer: first,
    expires_at: row.expires_at,
    tries_left: MAX_PIN_TRIES - row.attempts,
  };
}

/** The phone submits the PIN. Only one approval can ever run for an intent. */
export async function approveIntent(id: string, token: unknown, pin: unknown) {
  checkToken(id, token);
  const row = await load(id);
  if (row.status === "paid") return { status: "paid" as const };
  if (row.status !== "pending")
    throw new HttpError(
      409,
      row.status === "expired"
        ? "This QR has expired. Generate a new one."
        : "This payment is already being processed.",
    );

  const { data: prof } = await db().from("profiles").select("*").eq("id", row.user_id).single();
  const profile = prof as Profile;

  // Check the PIN before claiming the intent, so a typo doesn't burn the QR.
  try {
    checkPin(profile, pin);
  } catch (e) {
    const attempts = row.attempts + 1;
    await db()
      .from("payment_intents")
      .update({ attempts, ...(attempts >= MAX_PIN_TRIES ? { status: "failed", error: "Too many wrong PINs." } : {}) })
      .eq("id", id);
    if (attempts >= MAX_PIN_TRIES) throw new HttpError(429, "Too many wrong PINs. This QR is now blocked.");
    throw e instanceof HttpError ? new HttpError(401, `Incorrect PIN. ${MAX_PIN_TRIES - attempts} tries left.`) : e;
  }

  const { data: claimed } = await db()
    .from("payment_intents")
    .update({ status: "processing" })
    .eq("id", id)
    .eq("status", "pending")
    .select("id");
  if (!claimed?.length) throw new HttpError(409, "This payment is already being processed.");

  try {
    const payment = await pay(profile, {
      kind: row.kind,
      loanId: row.loan_id ?? undefined,
      amount: Number(row.amount),
      method: "upi",
      qr: true,
      pin: String(pin),
    });
    await db().from("payment_intents").update({ status: "paid", payment_id: payment.id }).eq("id", id);
    return { status: "paid" as const, ref: payment.ref };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db().from("payment_intents").update({ status: "failed", error: message }).eq("id", id);
    throw e;
  }
}
