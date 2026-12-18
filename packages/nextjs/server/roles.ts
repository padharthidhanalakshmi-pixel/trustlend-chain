import { cache } from "react";
import { HttpError } from "./http";
import { needsSecondStep } from "./session";
import { createClient } from "./supabase";
import { createAdminClient } from "./supabaseAdmin";
import type { Profile, Role } from "@/types/app";
import "server-only";

/**
 * Signed-in user + profile (role), or null. Creates the profile row if the trigger missed it.
 * Wrapped in React `cache` so the layout and the page share one lookup per request.
 */
export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  if (await needsSecondStep(supabase)) return null; // password ok, authenticator code still missing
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
  if ((profile as Profile | null)?.blocked) return null; // blocked by an admin: no page or API access
  return { user, profile: profile as Profile };
});

/** Use in API routes: throws 401/403 unless the user has one of `roles` (none given = any signed-in user). */
export async function requireRole(...roles: Role[]) {
  const s = await getSession();
  if (!s) throw new HttpError(401, "Please sign in.");
  if (roles.length && !roles.includes(s.profile.role))
    throw new HttpError(403, `This action needs the ${roles.join(" or ")} role (you are ${s.profile.role}).`);
  return s;
}

export const displayName = (p: Pick<Profile, "full_name" | "email">) => p.full_name || p.email?.split("@")[0] || "User";
