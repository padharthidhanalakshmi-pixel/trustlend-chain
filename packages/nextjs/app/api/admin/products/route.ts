import { fail, handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

const FIELDS = ["name", "description", "min_amount", "max_amount", "max_tenure", "base_rate_bps", "active"] as const;
const pick = (b: Record<string, unknown>) => Object.fromEntries(FIELDS.filter(f => f in b).map(f => [f, b[f]]));

export const GET = handler(async () => {
  await requireRole("admin");
  const { data } = await createAdminClient().from("loan_products").select("*").order("created_at");
  return ok(data ?? []);
});

export const POST = handler(async (req: Request) => {
  await requireRole("admin");
  const body = pick(await req.json());
  if (!body.name) return fail("Name is required.");
  const { data, error } = await createAdminClient().from("loan_products").insert(body).select().single();
  if (error) return fail(error.message);
  return ok(data, 201);
});

export const PATCH = handler(async (req: Request) => {
  await requireRole("admin");
  const { id, ...rest } = await req.json();
  const { data, error } = await createAdminClient()
    .from("loan_products")
    .update(pick(rest))
    .eq("id", id)
    .select()
    .single();
  if (error) return fail(error.message);
  return ok(data);
});
