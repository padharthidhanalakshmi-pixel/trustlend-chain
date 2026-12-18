import { HttpError } from "./http";
import { createClient } from "./supabase";
import { createAdminClient } from "./supabaseAdmin";
import type { Profile, Role } from "@/types/app";
import "server-only";

/** Signed-in user + profile (role), or null. Creates the profile row if the trigger missed it. */
export async function getSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const admin = createAdminClient();
  let { data: profile } = await admin.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (!profile) {
    const { data } = await admin
      .from("profiles")
      .upsert({
        id: user.id,
        email: user.email,
        full_name: (user.user_metadata?.full_name as string) ?? (user.user_metadata?.name as string) ?? null,
        role: "borrower",
      })
      .select()
      .single();
    profile = data;
  }
  return { user, profile: profile as Profile };
}

/** Use in API routes: throws 401/403 unless the user has one of `roles` (none given = any signed-in user). */
export async function requireRole(...roles: Role[]) {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Please sign in.");
  if (roles.length && !roles.includes(s.profile.role))
    throw new HttpError(403, `This action needs the ${roles.join(" or ")} role (you are ${s.profile.role}).`);
  return s;
}

export const displayName = (p: Pick<Profile, "full_name" | "email">) => p.full_name || p.email?.split("@")[0] || "User";
