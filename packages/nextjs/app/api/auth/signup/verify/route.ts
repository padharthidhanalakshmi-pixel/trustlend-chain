import { after } from "next/server";
import { fail, handler, ok } from "@/server/http";
import { emailLockerId } from "@/server/locker";
import { checkOtp } from "@/server/otp";
import { createClient } from "@/server/supabase";

// Step 2 of signup: check the code, then create the account and sign the user in (session cookies set here).
export const POST = handler(async (req: Request) => {
  const { name, email: raw, password, code } = await req.json();
  const role = "borrower"; // public signup is for customers; lender, auditor and admin access is granted by an admin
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
  // DigiLocker (demo) issues the new customer's sample ID and emails it as a PDF for KYC
  const userId = data.user?.id;
  if (userId) after(() => emailLockerId(userId, String(name ?? "")).catch(e => console.error("locker", e)));
  return ok({ userId: data.user?.id });
});
