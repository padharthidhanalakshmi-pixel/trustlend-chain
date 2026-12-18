import { after } from "next/server";
import { partyId, readParty, sendFast } from "./chain";
import { mailUser } from "./email";
import { HttpError } from "./http";
import { ensureParty } from "./identity";
import { checkPin } from "./kyc";
import { logCall } from "./ledger";
import { getLoan, repay } from "./loans";
import { pushNotice } from "./notifications";
import { createAdminClient } from "./supabaseAdmin";
import type { Payment, PaymentMethod, Profile } from "@/types/app";
import "server-only";

const db = () => createAdminClient();
const METHODS: PaymentMethod[] = ["upi", "card", "netbanking", "wallet"];
const MAX_TOPUP = 200_000;

/** Keeps only what a receipt needs: never a full card number or UPI handle. */
function maskDetail(method: PaymentMethod, raw: unknown) {
  const v = String(raw ?? "").trim();
  if (method === "upi") {
    if (!/^[\w.-]{2,}@[a-z]{2,}$/i.test(v)) throw new HttpError(400, "Enter a UPI ID like name@bank.");
    const [name, bank] = v.split("@");
    return `${name.slice(0, 2)}***@${bank}`;
  }
  if (method === "card") {
    const digits = v.replace(/\D/g, "");
    if (digits.length !== 16) throw new HttpError(400, "Enter a 16-digit card number (use a test number).");
    return `•••• ${digits.slice(-4)}`;
  }
  if (method === "netbanking") {
    if (v.length < 2) throw new HttpError(400, "Choose your bank.");
    return v.slice(0, 40);
  }
  return "TrustLend balance";
}

async function record(p: Omit<Payment, "id" | "ref" | "created_at" | "status"> & { status?: Payment["status"] }) {
  const { data, error } = await db().from("payments").insert(p).select("*, loan:loans(ref)").single();
  if (error) throw error;
  return data as Payment;
}

/** On-chain demo-credit balance. Capped at 1.5 s so a slow RPC never holds up a page. */
export async function walletBalance(profile: Profile) {
  const timeout = new Promise<null>(r => setTimeout(() => r(null), 1500));
  const read = readParty(partyId(profile.id))
    .then(p => p.balance)
    .catch(() => null);
  return Promise.race([read, timeout]);
}

/**
 * Sandbox checkout. Bank methods (UPI / card / net banking) simulate the money arriving by minting the
 * same amount of demo credits first; the repayment itself is enforced by the smart contract.
 */
export async function pay(
  profile: Profile,
  input: {
    kind: "emi" | "prepay" | "topup";
    loanId?: string;
    amount: number;
    method: PaymentMethod;
    detail?: string;
    /** Approved by scanning the QR on a phone: no UPI ID is typed. */
    qr?: boolean;
    pin: string;
  },
) {
  if (profile.role !== "borrower") throw new HttpError(403, "Only customers can make payments.");
  checkPin(profile, input.pin);
  const method = METHODS.includes(input.method) ? input.method : null;
  if (!method) throw new HttpError(400, "Choose a payment method.");
  const amount = Math.round(Number(input.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter an amount.");
  const detail = input.qr && method === "upi" ? "UPI QR · approved on phone" : maskDetail(method, input.detail);
  await ensureParty(profile);

  if (input.kind === "topup") {
    if (method === "wallet") throw new HttpError(400, "Add money from UPI, card or net banking.");
    if (amount > MAX_TOPUP)
      throw new HttpError(400, `You can add up to ₹${MAX_TOPUP.toLocaleString("en-IN")} at a time.`);
    const hash = await sendFast("mintCredits", [partyId(profile.id), BigInt(amount)]);
    await logCall({
      actor_id: profile.id,
      action: "mintCredits",
      args: { amount, method },
      status: "success",
      tx_hash: hash,
    });
    return record({
      user_id: profile.id,
      loan_id: null,
      kind: "topup",
      direction: "in",
      amount,
      method,
      method_detail: detail,
      tx_hash: hash,
    });
  }

  const loan = await getLoan(String(input.loanId ?? ""));
  if (loan.borrower_id !== profile.id) throw new HttpError(404, "Loan not found.");
  if (loan.status !== "disbursed") throw new HttpError(409, "This loan has no payment due.");
  const outstanding = Number(loan.total_due) - Number(loan.repaid);
  if (amount > outstanding)
    throw new HttpError(400, `You owe ₹${outstanding.toLocaleString("en-IN")} on this loan. Enter that or less.`);

  let fundingTx: string | null = null;
  if (method !== "wallet") {
    // Broadcast the sandbox "bank transfer" and continue; the repayment tx queues behind it on-chain.
    const hash = await sendFast("mintCredits", [partyId(profile.id), BigInt(amount)]);
    fundingTx = hash;
    await logCall({
      actor_id: profile.id,
      action: "mintCredits",
      args: { amount, method, loan: loan.ref },
      status: "success",
      tx_hash: hash,
    });
  }
  await repay(profile, loan.id, amount, { funded: !!fundingTx });
  const payment = await record({
    user_id: profile.id,
    loan_id: loan.id,
    kind: input.kind === "prepay" ? "prepay" : "emi",
    direction: "out",
    amount,
    method,
    method_detail: detail,
    tx_hash: fundingTx,
  });
  const rupees = `₹${amount.toLocaleString("en-IN")}`;
  const closed = amount >= outstanding;
  await pushNotice(profile.id, {
    kind: "payment",
    title: closed ? `Loan ${loan.ref} fully repaid` : `EMI paid · ${rupees}`,
    body: `${rupees} paid on ${loan.ref} by ${method.toUpperCase()}. Receipt ${payment.ref}.`,
    href: `/loans/${loan.id}`,
  });
  after(() =>
    mailUser(
      profile.id,
      closed ? `Loan ${loan.ref} fully repaid 🎉` : `Payment successful · ${rupees}`,
      `<p>Your payment of <b>${rupees}</b> on loan <b>${loan.ref}</b> was successful.</p>
       <p>Receipt: <b>${payment.ref}</b><br>Paid via: ${method.toUpperCase()}${detail ? ` · ${detail}` : ""}<br>
       ${closed ? "This loan is now <b>closed</b>. Thank you for repaying on time!" : `Still to pay on this loan: <b>₹${(outstanding - amount).toLocaleString("en-IN")}</b>.`}</p>`,
      { label: "View receipt", href: `/loans/${loan.id}` },
    ),
  );
  await pushNotice([loan.lender_id], {
    kind: "payment",
    title: `Repayment received · ${loan.ref}`,
    body: `${rupees} received${closed ? "; the loan is now closed" : ""}.`,
    href: `/loans/${loan.id}`,
  });
  return payment;
}

export async function listPayments(userId: string, limit = 100) {
  const { data, error } = await db()
    .from("payments")
    .select("*, loan:loans(ref)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as Payment[];
}
