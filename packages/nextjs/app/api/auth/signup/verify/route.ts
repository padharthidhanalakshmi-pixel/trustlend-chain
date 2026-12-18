import { fail, handler, ok } from "@/server/http";
import { checkOtp } from "@/server/otp";
import { createClient } from "@/server/supabase";

// Step 2 of signup: check the code, then create the account and sign the user in (session cookies set here).
export const POST = handler(async (req: Request) => {
  const { name, email: raw, password, code, role: rawRole } = await req.json();
  const role = rawRole === "lender" ? "lender" : "borrower"; // admin/auditor are granted by an admin, never self-chosen
  const email = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!/^\d{6}$/.test(String(code ?? ""))) return fail("Enter the 6-digit code.");

  await checkOtp(email, String(code));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: String(name ?? "").trim(), role, email_verified_via_otp: true } },
  });
  if (error)
    return fail(
      error.message.includes("registered")
        ? "An account with this email already exists. Log in instead."
        : error.message,
    );
  if (!data.session) return fail("Account created, but sign-in failed. Please log in.");
  return ok({ userId: data.user?.id });
});
