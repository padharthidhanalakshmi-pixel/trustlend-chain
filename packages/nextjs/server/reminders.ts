import { schedule } from "./credit";
import { SITE_URL, emailLayout, mailUser, sendEmail } from "./email";
import { pushNotice } from "./notifications";
import { createAdminClient } from "./supabaseAdmin";
import type { Loan } from "@/types/app";
import "server-only";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Reminder points before an EMI is due, largest first. */
export const THRESHOLDS = [
  { key: "10d", ms: 10 * DAY, label: "in 10 days" },
  { key: "5d", ms: 5 * DAY, label: "in 5 days" },
  { key: "2d", ms: 2 * DAY, label: "in 2 days" },
  { key: "1d", ms: DAY, label: "tomorrow" },
  { key: "1h", ms: HOUR, label: "in 1 hour" },
] as const;

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function reminderEmail(p: { ref: string; n: number; amount: number; due: string; label: string; overdue: boolean }) {
  const subject = p.overdue
    ? `Overdue: EMI ${p.n} of ${inr(p.amount)} on ${p.ref}`
    : `Reminder: EMI ${p.n} of ${inr(p.amount)} is due ${p.label}`;
  const body = p.overdue
    ? `<p>Your EMI <b>#${p.n}</b> of <b>${inr(p.amount)}</b> on loan <b>${p.ref}</b> was due on <b>${when(p.due)}</b> and is still unpaid.</p>
       <p>While an EMI is overdue, new borrowing is paused, and a late payment moves your credit limit one step down when the loan closes. Pay now to keep your record clean.</p>`
    : `<p>Your EMI <b>#${p.n}</b> of <b>${inr(p.amount)}</b> on loan <b>${p.ref}</b> is due <b>${p.label}</b> — on <b>${when(p.due)}</b>.</p>
       <p>Pay on time and your credit limit moves up a step when the loan closes. You can pay by scanning a UPI QR and entering your PIN.</p>`;
  return { subject, body };
}

/**
 * Sends due-date reminders for the next unpaid EMI of every active loan. Run every ~15 minutes
 * (Supabase pg_cron → /api/cron/reminders). Each (loan, EMI, threshold) is sent once; when a run finds
 * several thresholds already passed (e.g. a 1-week loan is created inside the 10-day window) only the
 * closest one is sent and the earlier ones are marked done.
 */
export async function runReminders(now = Date.now()) {
  const db = createAdminClient();
  const { data: loans } = await db.from("loans").select("*").eq("status", "disbursed");
  if (!loans?.length) return { checked: 0, sent: [] as string[] };
  const ids = loans.map(l => l.id);
  const [{ data: pays }, { data: done }] = await Promise.all([
    db.from("payments").select("loan_id, amount, created_at").in("loan_id", ids).in("kind", ["emi", "prepay"]),
    db.from("reminders_sent").select("loan_id, installment, threshold").in("loan_id", ids),
  ]);
  const sentKey = new Set((done ?? []).map(r => `${r.loan_id}:${r.installment}:${r.threshold}`));
  const sent: string[] = [];

  for (const loan of loans as Loan[]) {
    const inst = schedule(
      loan,
      (pays ?? []).filter(p => p.loan_id === loan.id),
    ).find(i => i.status !== "paid");
    if (!inst) continue;
    const left = new Date(inst.due).getTime() - now;
    const amount = inst.amount - inst.paid;

    let pick: { key: string; label: string } | null = null;
    let covered: string[] = [];
    if (left <= 0) {
      pick = { key: "overdue", label: "overdue" };
      covered = [...THRESHOLDS.map(t => t.key), "overdue"];
    } else {
      const hit = THRESHOLDS.filter(t => left <= t.ms);
      if (hit.length) {
        const tightest = hit[hit.length - 1];
        pick = tightest;
        covered = hit.map(t => t.key);
      }
    }
    if (!pick || sentKey.has(`${loan.id}:${inst.n}:${pick.key}`)) continue;

    const { subject, body } = reminderEmail({
      ref: loan.ref,
      n: inst.n,
      amount,
      due: inst.due,
      label: pick.label,
      overdue: pick.key === "overdue",
    });
    await db.from("reminders_sent").upsert(
      covered.map(threshold => ({ loan_id: loan.id, installment: inst.n, threshold })),
      { onConflict: "loan_id,installment,threshold", ignoreDuplicates: true },
    );
    await pushNotice(loan.borrower_id, {
      kind: "payment",
      title: subject,
      body: body
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim(),
      href: "/dashboard",
    });
    await mailUser(loan.borrower_id, subject, body, { label: "Pay now", href: "/dashboard" });
    sent.push(`${loan.ref} EMI ${inst.n} → ${pick.key}`);
  }
  return { checked: loans.length, sent };
}

/** Admin demo: send a sample reminder (any threshold) to an email address, without touching real loans. */
export async function sendSampleReminder(to: string, threshold: string) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("Enter a valid email address.");
  const t = THRESHOLDS.find(x => x.key === threshold);
  const due = new Date(Date.now() + (t?.ms ?? -DAY)).toISOString();
  const { subject, body } = reminderEmail({
    ref: "TL-SAMPLE",
    n: 2,
    amount: 5263,
    due,
    label: t?.label ?? "overdue",
    overdue: !t,
  });
  await sendEmail({
    to,
    subject: `[Sample] ${subject}`,
    html: emailLayout(subject, body, { label: "Pay now", href: `${SITE_URL}/dashboard` }),
  });
  return { sent: true };
}
