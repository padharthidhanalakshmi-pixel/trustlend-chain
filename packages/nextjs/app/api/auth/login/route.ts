import { checkCaptcha, checkPictureCaptcha } from "@/server/captcha";
import { fail, handler, ok } from "@/server/http";
import { needsSecondStep } from "@/server/session";
import { createClient } from "@/server/supabase";

// Password login goes through the server so the captcha cannot be skipped by calling Supabase directly.
// Customers (borrowers) solve the picture captcha; staff solve the digits captcha and then their authenticator code.
export const POST = handler(async (req: Request) => {
  const { email, password, captcha, picks, token } = await req.json();
  const picture = Array.isArray(picks);
  const passed = picture
    ? checkPictureCaptcha(token, picks)
    : typeof captcha === "string" && /^\d{5}$/.test(captcha.trim()) && checkCaptcha(token, captcha);
  if (!passed)
    return fail(
      picture ? "Those pictures weren't right. Try the new set." : "The captcha didn't match. Try the new one.",
      400,
    );
  if (typeof email !== "string" || typeof password !== "string" || !email || !password)
    return fail("Enter your email and password.", 400);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
  if (error) {
    if (/banned/i.test(error.message))
      return fail("This account has been blocked by an administrator. Contact support.", 403);
    return fail(error.message === "Invalid login credentials" ? "Incorrect email or password." : error.message, 401);
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  const customer = (profile?.role ?? "borrower") === "borrower";
  if (customer !== picture) {
    await supabase.auth.signOut();
    return fail(
      customer
        ? "This is a customer account. Use the Customer tab to log in."
        : "This is a staff account. Use the Staff tab to log in.",
      400,
    );
  }

  // Staff accounts (lender / admin / auditor) also need the code from their authenticator app.
  if (await needsSecondStep(supabase)) return ok({ ok: true, mfa: true });
  return ok({ ok: true });
});
