import { HttpError } from "./http";
import { createClient } from "./supabase";
import "server-only";

/** Use in any API route: returns the signed-in user + a Supabase client scoped to them (RLS applies). */
export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new HttpError(401, "Not signed in");
  return { user, supabase };
}
