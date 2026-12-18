import { sendEmail } from "@/server/email";
import { otpEmail } from "@/server/emails";
import { fail, handler, ok } from "@/server/http";
import { RESEND_COOLDOWN_MS, issueOtp } from "@/server/otp";
import { createAdminClient } from "@/server/supabaseAdmin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Forgot password, step 1: if an account exists, email it a 6-digit reset code.
export const POST = handler(async (req: Request) => {
  const { email: raw } = await req.json();
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) return fail("Enter a valid email address.");

  // generateLink doesn't send anything; we only use it to look the user up by email.
  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email });
  if (error || !data.user) return fail("No account found with this email.", 404);

  const code = await issueOtp(email, "reset");
  await sendEmail({ to: email, ...otpEmail(String(data.user.user_metadata?.full_name ?? ""), code, "reset") });
  return ok({ sent: true, resendInSec: RESEND_COOLDOWN_MS / 1000 });
});
