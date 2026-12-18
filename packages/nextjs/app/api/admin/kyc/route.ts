import { fail, handler, ok } from "@/server/http";
import { reviewKyc } from "@/server/kyc";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

export const maxDuration = 60;

export const GET = handler(async (req: Request) => {
  await requireRole("admin");
  const status = new URL(req.url).searchParams.get("status") ?? "pending";
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id,full_name,email,city,kyc_status,kyc,finance,credit_limit,credit_score,created_at")
    .eq("role", "borrower")
    .eq("kyc_status", status)
    .order("created_at", { ascending: false });
  return ok(data ?? []);
});

export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("admin");
  const { userId, decision, note } = await req.json();
  if (!["approve", "reject"].includes(decision)) return fail("Choose approve or reject.");
  if (decision === "reject" && String(note ?? "").trim().length < 3) return fail("Give a reason for rejecting.");
  return ok(await reviewKyc(profile, String(userId), decision, String(note ?? "")));
});
