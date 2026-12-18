import { checkCaptcha } from "@/server/captcha";
import { fail, handler, ok } from "@/server/http";
import { needsSecondStep } from "@/server/session";
import { createClient } from "@/server/supabase";

// Password login goes through the server so the captcha cannot be skipped by calling Supabase directly.
export const POST = handler(async (req: Request) => {
  const { email, password, captcha, token } = await req.json();
  if (!checkCaptcha(token, captcha)) return fail("The captcha didn't match. Try the new one.", 400);
  if (typeof email !== "string" || typeof password !== "string" || !email || !password)
    return fail("Enter your email and password.", 400);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) {
    if (/banned/i.test(error.message))
      return fail("This account has been blocked by an administrator. Contact support.", 403);
    return fail(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message, 401);
  }
  // Staff accounts (lender / admin / auditor) also need the code from their authenticator app.
  if (await needsSecondStep(supabase)) return ok({ ok: true, mfa: true });
  return ok({ ok: true });
});
