import { after } from "next/server";
import { mailUser } from "./email";
import { HttpError } from "./http";
import { pushNotice } from "./notifications";
import { createAdminClient } from "./supabaseAdmin";
import { predict } from "@/lib/risk";
import { instalments } from "@/lib/tenure";
import type { Applicant, CreditHistory, Installment, Loan, Payment, Profile, RiskCategory } from "@/types/app";
import "server-only";

const db = () => createAdminClient();
const DAY = 86_400_000;

const addMonths = (iso: string, n: number) => {
  const d = new Date(iso);
  d.setMonth(d.getMonth() + n);
  return d;
};

/** EMI for an approved loan (equal instalments, the last one absorbs rounding; a days-loan is one repayment). */
export function emiOf(loan: Pick<Loan, "total_due" | "tenure_months" | "tenure_days">) {
  return Math.ceil(Number(loan.total_due ?? 0) / instalments(loan));
}

/**
 * Instalment schedule from the disbursal date. A payment counts towards the earliest unpaid instalment;
 * an instalment is on time if the running total paid reached it by its due date.
 */
export function schedule(loan: Loan, payments: Pick<Payment, "amount" | "created_at">[] = []): Installment[] {
  if (!loan.total_due || !["disbursed", "closed"].includes(loan.status)) return [];
  const start = loan.disbursed_at ?? loan.updated_at;
  const total = Number(loan.total_due);
  const emi = emiOf(loan);
  const now = Date.now();
  const sorted = [...payments].sort((a, b) => +new Date(a.created_at) - +new Date(b.created_at));
  // Loans repaid before payments were itemised: treat the recorded total as paid on time.
  const itemised = sorted.reduce((s, p) => s + Number(p.amount), 0);
  const legacy = Math.max(0, Number(loan.repaid) - itemised);

  const paidSoFar = Math.min(Number(loan.repaid), total);
  const count = instalments(loan);
  const out: Installment[] = [];
  for (let n = 1; n <= count; n++) {
    const due = loan.tenure_days ? new Date(+new Date(start) + loan.tenure_days * DAY) : addMonths(start, n);
    const amount = n === count ? total - emi * (count - 1) : emi;
    const target = Math.min(total, emi * n); // cumulative amount owed once this instalment is due
    const paid = Math.max(0, Math.min(amount, paidSoFar - (target - amount)));
    const paidByDue =
      legacy + sorted.filter(p => +new Date(p.created_at) <= +due).reduce((s, p) => s + Number(p.amount), 0);
    const prevSettled = n === 1 || out[n - 2].status === "paid";
    const status: Installment["status"] =
      paid >= amount ? "paid" : +due < now ? "overdue" : prevSettled && +due - now < 31 * DAY ? "due" : "upcoming";
    out.push({ n, due: due.toISOString(), amount, paid, status, late: status === "paid" && paidByDue < target });
  }
  return out;
}

export async function paymentsByLoan(userId: string) {
  const { data } = await db()
    .from("payments")
    .select("loan_id, amount, created_at")
    .eq("user_id", userId)
    .in("kind", ["emi", "prepay"])
    .eq("status", "success");
  const map = new Map<string, { amount: number; created_at: string }[]>();
  for (const p of data ?? []) {
    if (!p.loan_id) continue;
    map.set(p.loan_id, [...(map.get(p.loan_id) ?? []), p]);
  }
  return map;
}

/** Everything the platform knows about a customer's borrowing behaviour. */
export async function creditHistory(userId: string): Promise<CreditHistory & { loans: Loan[] }> {
  const { data } = await db()
    .from("loans")
    .select("*, product:loan_products(name)")
    .eq("borrower_id", userId)
    .order("created_at", { ascending: false });
  const loans = (data ?? []) as Loan[];
  const pays = await paymentsByLoan(userId);
  const now = Date.now();

  let due = 0;
  let onTime = 0;
  let missed = 0;
  for (const l of loans) {
    for (const i of schedule(l, pays.get(l.id))) {
      if (+new Date(i.due) > now && i.status !== "paid") continue;
      due++;
      if (i.status === "paid" && !i.late) onTime++;
      else missed++;
    }
  }
  const active = loans.filter(l => l.status === "disbursed");
  return {
    loans,
    loans_total: loans.length,
    loans_active: active.length,
    loans_closed: loans.filter(l => l.status === "closed").length,
    loans_rejected: loans.filter(l => l.status === "rejected").length,
    borrowed_total: loans
      .filter(l => ["disbursed", "closed"].includes(l.status))
      .reduce((s, l) => s + Number(l.amount), 0),
    repaid_total: loans.reduce((s, l) => s + Number(l.repaid), 0),
    outstanding: active.reduce((s, l) => s + Number(l.total_due ?? 0) - Number(l.repaid), 0),
    installments_due: due,
    installments_on_time: onTime,
    installments_missed: missed,
    on_time_ratio: due ? onTime / due : null,
  };
}

/**
 * The model's inputs for this customer: the declared profile from onboarding, with repayment behaviour
 * replaced by what the platform has actually observed once any instalment has fallen due.
 */
export function applicantFor(profile: Profile, history?: CreditHistory | null): Applicant {
  const f = profile.finance;
  if (!f) throw new Error("Complete your profile first.");
  const observed = history?.on_time_ratio;
  return {
    monthly_income: f.monthly_income,
    existing_emi: f.existing_emi,
    employment_years: f.employment_years,
    credit_utilization: f.credit_utilization,
    savings_months: f.savings_months,
    on_time_ratio: observed ?? f.on_time_ratio,
    missed_payments_12m: history?.installments_due ? history.installments_missed : f.missed_payments_12m,
  };
}

// ───────────── credit policy: limit ladder ─────────────

export const DEFAULT_LADDER = [5_000, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000, 150_000];

/** Admin-set ladder of credit limits. A new customer starts on the first step. */
export async function getPolicy() {
  const { data } = await db().from("credit_policy").select("ladder, updated_at").eq("id", 1).maybeSingle();
  const ladder = (data?.ladder as number[] | undefined)?.map(Number).filter(n => n > 0) ?? DEFAULT_LADDER;
  return { ladder: ladder.length ? ladder : DEFAULT_LADDER, updated_at: data?.updated_at ?? null };
}

export const limitFor = (tier: number, ladder: number[]) => ladder[Math.max(0, Math.min(tier, ladder.length - 1))];

/** Admin saves a new ladder; every verified customer's limit moves to the same step on the new ladder. */
export async function setPolicy(adminId: string, raw: unknown) {
  const ladder = Array.isArray(raw) ? raw.map(n => Math.round(Number(n))) : [];
  if (ladder.length < 2 || ladder.length > 12) throw new HttpError(400, "Give between 2 and 12 steps.");
  if (ladder.some(n => !Number.isFinite(n) || n < 1000 || n > 1_000_000))
    throw new HttpError(400, "Each step must be between ₹1,000 and ₹10,00,000.");
  if (ladder.some((n, i) => i > 0 && n <= ladder[i - 1]))
    throw new HttpError(400, "Each step must be higher than the one before.");
  await db().from("credit_policy").upsert({ id: 1, ladder, updated_by: adminId, updated_at: new Date().toISOString() });

  const { data: customers } = await db().from("profiles").select("id, limit_tier").eq("kyc_status", "verified");
  await Promise.all(
    (customers ?? []).map(c => {
      const tier = Math.min(Number(c.limit_tier ?? 0), ladder.length - 1);
      return db()
        .from("profiles")
        .update({ limit_tier: tier, credit_limit: limitFor(tier, ladder) })
        .eq("id", c.id);
    }),
  );
  return { ladder, customers: customers?.length ?? 0 };
}

/** AI score for the customer's profile (shown on the credit page; the limit itself follows the ladder). */
export function creditLine(applicant: Applicant) {
  const r = predict(applicant, applicant.monthly_income * 3, 12);
  return { score: r.score, category: r.category as RiskCategory, pd: r.pd };
}

/**
 * Runs once when a loan is fully repaid: every instalment on time → one step up the ladder;
 * any instalment late → one step down (never below the first step).
 */
export async function reviewLimitAfterClose(userId: string, loanId: string) {
  const { data: loan } = await db().from("loans").select("*").eq("id", loanId).single();
  if (!loan || loan.status !== "closed" || loan.limit_reviewed) return null;
  const { data: pays } = await db()
    .from("payments")
    .select("amount, created_at")
    .eq("loan_id", loanId)
    .in("kind", ["emi", "prepay"]);
  const late = schedule(loan as Loan, pays ?? []).some(i => i.late || i.status === "overdue");
  const { ladder } = await getPolicy();
  const { data: prof } = await db().from("profiles").select("limit_tier").eq("id", userId).single();
  const from = Number(prof?.limit_tier ?? 0);
  const to = late ? Math.max(0, from - 1) : Math.min(ladder.length - 1, from + 1);
  await db()
    .from("profiles")
    .update({ limit_tier: to, credit_limit: limitFor(to, ladder) })
    .eq("id", userId);
  await db().from("loans").update({ limit_reviewed: true }).eq("id", loanId);
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  if (to !== from)
    after(() =>
      mailUser(
        userId,
        late ? "Your credit limit was reduced" : "Your credit limit went up 🎉",
        late
          ? `<p>An instalment of <b>${loan.ref}</b> was paid after its due date, so your limit moved from <b>${inr(limitFor(from, ladder))}</b> to <b>${inr(limitFor(to, ladder))}</b>.</p><p>Repay your next loan on time to climb back up.</p>`
          : `<p>You repaid <b>${loan.ref}</b> on time. Your limit went up from <b>${inr(limitFor(from, ladder))}</b> to <b>${inr(limitFor(to, ladder))}</b>.</p>`,
        { label: "See your credit line", href: "/policy" },
      ),
    );
  await pushNotice(userId, {
    kind: "limit",
    href: "/policy",
    ...(to === from
      ? { title: `Loan ${loan.ref} closed`, body: `Your limit stays at ${inr(limitFor(to, ladder))}.` }
      : late
        ? {
            title: "Credit limit reduced",
            body: `An instalment of ${loan.ref} was paid late, so your limit moved from ${inr(limitFor(from, ladder))} to ${inr(limitFor(to, ladder))}.`,
          }
        : {
            title: "Credit limit increased 🎉",
            body: `You repaid ${loan.ref} on time. Your limit went up from ${inr(limitFor(from, ladder))} to ${inr(limitFor(to, ladder))}.`,
          }),
  });
  return { late, from: limitFor(from, ladder), to: limitFor(to, ladder) };
}

/** Any instalment past its due date and unpaid blocks new borrowing until it is cleared. */
export const hasOverdue = (loans: Loan[], pays: Map<string, { amount: number; created_at: string }[]>) =>
  loans.some(l => schedule(l, pays.get(l.id)).some(i => i.status === "overdue"));

/** Principal still in use across applications that are not closed, rejected or repaid. */
export function limitInUse(loans: Loan[]) {
  return loans
    .filter(l => ["assessed", "approved", "disbursed", "submitted"].includes(l.status))
    .reduce(
      (s, l) => s + (l.status === "disbursed" ? Math.max(0, Number(l.amount) - Number(l.repaid)) : Number(l.amount)),
      0,
    );
}
