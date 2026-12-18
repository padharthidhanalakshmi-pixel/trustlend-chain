import { creditHistory, schedule } from "@/server/credit";
import { handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

// A customer's own history; lenders/admins/auditors can look up an applicant with ?user=<id>.
export const GET = handler(async (req: Request) => {
  const { profile } = await requireRole();
  const asked = new URL(req.url).searchParams.get("user");
  const userId = profile.role === "borrower" || !asked ? profile.id : asked;
  const history = await creditHistory(userId);
  const { data: pays } = await createAdminClient()
    .from("payments")
    .select("loan_id, amount, created_at")
    .eq("user_id", userId)
    .in("kind", ["emi", "prepay"]);
  const loans = history.loans.map(l => ({
    ...l,
    schedule: schedule(
      l,
      (pays ?? []).filter(p => p.loan_id === l.id),
    ),
  }));
  const { data: who } = await createAdminClient()
    .from("profiles")
    .select("full_name,credit_score,credit_limit,kyc_status,created_at")
    .eq("id", userId)
    .single();
  return ok({ ...history, loans, profile: who });
});
