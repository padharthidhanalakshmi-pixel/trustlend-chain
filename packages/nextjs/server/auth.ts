import { HttpError } from "./http";
import { createClient } from "./supabase";
import "server-only";

/** Use in any API route: returns the signed-in user + a Supabase client scoped to them (RLS applies). */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims(); // local ES256 check, no network round trip
  const claims = data?.claims;
  if (!claims?.sub) throw new HttpError(401, "Not signed in");
  return { user: { id: claims.sub, email: claims.email }, supabase };
}
