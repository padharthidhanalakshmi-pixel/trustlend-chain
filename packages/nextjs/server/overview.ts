import { creditHistory, getPolicy, limitFor, limitInUse, schedule } from "./credit";
import { listPayments, walletBalance } from "./payments";
import { createAdminClient } from "./supabaseAdmin";
import type { Installment, Loan, Profile } from "@/types/app";
import "server-only";

export type NextDue = { loanId: string; ref: string; installment: Installment; outstanding: number } | null;

/** Everything the customer home screen shows, in one call. */
export async function customerOverview(profile: Profile) {
  const [history, payments, balance, policy] = await Promise.all([
    creditHistory(profile.id),
    listPayments(profile.id, 8),
    walletBalance(profile),
    getPolicy(),
  ]);
  const { data: allPays } = await createAdminClient()
    .from("payments")
    .select("loan_id, amount, created_at")
    .eq("user_id", profile.id)
    .in("kind", ["emi", "prepay"]);

  const active = history.loans.filter(l => l.status === "disbursed");
  let nextDue: NextDue = null;
  let overdue = false;
  for (const l of active) {
    const inst = schedule(
      l,
      (allPays ?? []).filter(p => p.loan_id === l.id),
    ).find(i => i.status !== "paid");
    if (inst?.status === "overdue") overdue = true;
    if (inst && (!nextDue || inst.due < nextDue.installment.due))
      nextDue = { loanId: l.id, ref: l.ref, installment: inst, outstanding: Number(l.total_due) - Number(l.repaid) };
  }

  const limit = Number(profile.credit_limit ?? 0);
  const inUse = limitInUse(history.loans);
  const tier = Number(profile.limit_tier ?? 0);
  const { loans, ...stats } = history;
  return {
    kyc_status: profile.kyc_status,
    credit_limit: limit,
    credit_score: profile.credit_score,
    in_use: inUse,
    available: overdue ? 0 : Math.max(0, limit - inUse),
    overdue,
    ladder: policy.ladder,
    tier,
    next_limit: tier < policy.ladder.length - 1 ? limitFor(tier + 1, policy.ladder) : null,
    balance,
    next_due: nextDue,
    history: stats,
    loans: loans.slice(0, 6) as Loan[],
    payments,
  };
}

export type CustomerOverview = Awaited<ReturnType<typeof customerOverview>>;
