import { after } from "next/server";
import { fail, handler, ok } from "@/server/http";
import { ensureParty } from "@/server/identity";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import type { Profile, Role } from "@/types/app";

const ROLES: Role[] = ["borrower", "lender", "admin", "auditor"];

export const GET = handler(async () => {
  await requireRole("admin");
  const { data } = await createAdminClient()
    .from("profiles")
    .select(
      "id,full_name,email,role,wallet_address,onchain_registered,credential_tx,kyc_status,credit_limit,blocked,created_at",
    )
    .order("created_at", { ascending: false });
  return ok(data ?? []);
});

// Changes a user's role; the new role is re-registered on-chain in the background.
export const PATCH = handler(async (req: Request) => {
  const { profile: me } = await requireRole("admin");
  const { id, role } = await req.json();
  if (!ROLES.includes(role)) return fail("Unknown role.");
  if (id === me.id && role !== "admin") return fail("You cannot remove your own admin role.");
  const { data, error } = await createAdminClient()
    .from("profiles")
    .update({ role, onchain_registered: false, credential: null, credential_tx: null })
    .eq("id", id)
    .select()
    .single();
  if (error) return fail(error.message);
  after(() => ensureParty(data as Profile).catch(console.error));
  return ok(data);
});
