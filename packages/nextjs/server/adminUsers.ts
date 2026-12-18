import { creditHistory } from "./credit";
import { HttpError } from "./http";
import { pushNotice } from "./notifications";
import { createAdminClient } from "./supabaseAdmin";
import type { Payment, Profile } from "@/types/app";
import "server-only";

const db = () => createAdminClient();

/** Everything an admin needs about one user: profile, KYC, credit line, loans, payments, history. */
export async function userDetail(id: string) {
  const { data: profile } = await db()
    .from("profiles")
    .select(
      "id,full_name,email,role,phone,city,kyc_status,kyc,finance,credit_limit,credit_score,limit_tier,wallet_address,onchain_registered,credential_tx,blocked,blocked_reason,blocked_at,created_at",
    )
    .eq("id", id)
    .maybeSingle();
  if (!profile) throw new HttpError(404, "User not found.");
  const [history, { data: payments }, { data: lent }, { data: auth }] = await Promise.all([
    creditHistory(id),
    db()
      .from("payments")
      .select("*, loan:loans(ref)")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db()
      .from("loans")
      .select("id,ref,status,amount,total_due,repaid,tenure_months,tenure_days,created_at")
      .eq("lender_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    db().auth.admin.getUserById(id),
  ]);
  const { loans, ...stats } = history;
  return {
    profile,
    last_sign_in_at: auth?.user?.last_sign_in_at ?? null,
    stats,
    loans,
    lent: lent ?? [],
    payments: (payments ?? []) as Payment[],
  };
}

/** Blocks or unblocks a user: Supabase refuses their logins and every page/API check sees the flag. */
export async function setBlocked(admin: Profile, id: string, blocked: boolean, reason: string) {
  if (id === admin.id) throw new HttpError(400, "You cannot block your own account.");
  if (blocked && reason.trim().length < 3) throw new HttpError(400, "Give a reason for blocking.");
  const { error } = await db().auth.admin.updateUserById(id, { ban_duration: blocked ? "876000h" : "none" });
  if (error) throw new HttpError(500, error.message);
  await db()
    .from("profiles")
    .update({
      blocked,
      blocked_reason: blocked ? reason.trim().slice(0, 300) : null,
      blocked_at: blocked ? new Date().toISOString() : null,
    })
    .eq("id", id);
  if (!blocked)
    await pushNotice(id, {
      kind: "info",
      title: "Your account is active again",
      body: "An administrator restored access.",
    });
  return { blocked };
}
