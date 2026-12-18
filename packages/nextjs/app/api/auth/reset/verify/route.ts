import { fail, handler, ok } from "@/server/http";
import { checkOtp } from "@/server/otp";
import { createClient } from "@/server/supabase";
import { createAdminClient } from "@/server/supabaseAdmin";

// Forgot password, step 2: check the code, sign the user in with a recovery token, then set the new password.
export const POST = handler(async (req: Request) => {
  const { email: raw, code, password } = await req.json();
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!/^\d{6}$/.test(String(code ?? ""))) return fail("Enter the 6-digit code.");
  if (!password || String(password).length < 8) return fail("Password must be at least 8 characters.");

  await checkOtp(email, String(code), "reset");

  const { data: link, error: linkError } = await createAdminClient().auth.admin.generateLink({
    type: "recovery",
    email,
  });
  if (linkError) return fail(linkError.message);

  const supabase = await createClient();
  const { error: otpError } = await supabase.auth.verifyOtp({
    type: "recovery",
    token_hash: link.properties.hashed_token,
  });
  if (otpError) return fail(otpError.message);

  const { error } = await supabase.auth.updateUser({ password: String(password) });
  // Re-entering the current password is harmless: the user proved the email and is now signed in.
  if (error && !/different from the old password/i.test(error.message)) return fail(error.message);
  return ok({ reset: true });
});
