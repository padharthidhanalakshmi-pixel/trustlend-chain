import { fail, handler, ok } from "@/server/http";
import { createClient } from "@/server/supabase";

/**
 * Second login step: checks the 6-digit code from the authenticator app (Microsoft / Google Authenticator).
 * On success Supabase upgrades the session to aal2 and the new cookies unlock the app.
 */
export const POST = handler(async (req: Request) => {
  const { code } = await req.json();
  if (!/^\d{6}$/.test(String(code ?? ""))) return fail("Enter the 6-digit code from your authenticator app.");
  const supabase = await createClient();
  const { data: factors, error: e1 } = await supabase.auth.mfa.listFactors();
  if (e1) return fail("Please log in again.", 401);
  const factor = factors.totp.find(f => f.status === "verified");
  if (!factor) return fail("No authenticator is set up for this account.", 400);
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: String(code) });
  if (error) return fail("That code didn't work. Codes change every 30 seconds — try the current one.", 401);
  return ok({ ok: true });
});
