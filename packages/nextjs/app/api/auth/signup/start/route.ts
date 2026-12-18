import { sendEmail } from "@/server/email";
import { otpEmail } from "@/server/emails";
import { fail, handler, ok } from "@/server/http";
import { RESEND_COOLDOWN_MS, issueOtp } from "@/server/otp";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Step 1 of signup: validate input and email a 6-digit code. No account is created yet.
export const POST = handler(async (req: Request) => {
  const { name, email: raw, password } = await req.json();
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!EMAIL_RE.test(email)) return fail("Enter a valid email address.");
  if (!name?.trim()) return fail("Enter your name.");
  if (!password || String(password).length < 8) return fail("Password must be at least 8 characters.");

  const code = await issueOtp(email);
  await sendEmail({ to: email, ...otpEmail(name.trim(), code) });
  return ok({ sent: true, resendInSec: RESEND_COOLDOWN_MS / 1000 });
});
