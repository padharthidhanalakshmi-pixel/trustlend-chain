import { handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

export const GET = handler(async () => {
  await requireRole();
  const { data } = await createAdminClient().from("loan_products").select("*").eq("active", true).order("min_amount");
  return ok(data ?? []);
});
