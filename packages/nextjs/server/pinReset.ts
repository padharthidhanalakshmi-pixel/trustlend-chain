import { cookies } from "next/headers";
import { checkPass } from "./captcha";
import { mailUser, sendEmail } from "./email";
import { otpEmail } from "./emails";
import { HttpError } from "./http";
import { mac } from "./kyc";
import { logCall } from "./ledger";
import { compareWithLocker } from "./locker";
import { pushNotice } from "./notifications";
import { RESEND_COOLDOWN_MS, checkOtp, issueOtp } from "./otp";
import { createAdminClient } from "./supabaseAdmin";
import type { Profile } from "@/types/app";
import { createHmac, timingSafeEqual } from "node:crypto";
import "server-only";

/**
 * Forgot / change payment PIN, four steps, each one unlocking the next:
 *  1. captcha pass            2. upload the PAN card (demo) → must be byte-identical to the issued card
 *  3. 6-digit email code       4. new PIN twice + type CONFIRM
 * Step 2 only emails the code if the card matched, and step 3 only hands out a 5-minute ticket
 * (httpOnly cookie, bound to the user) that step 4 needs. Nothing is kept in the database until step 4.
 */
const TICKET = "tl_pin_ticket";
const TICKET_TTL_MS = 5 * 60 * 1000;
const isDemoMail = (email: string) => /\.(test|demo)$/.test(email);

const sign = (userId: string, exp: number) =>
  createHmac("sha256", process.env.OTP_SECRET ?? "")
    .update(`pin-ticket:${userId}:${exp}`)
    .digest("base64url");

export async function startPinReset(profile: Profile, pass: unknown, file: File | null) {
  if (!checkPass(pass, "picture")) throw new HttpError(400, 'Please complete the "I\'m not a robot" check first.');
  if (!profile.email) throw new HttpError(400, "Your account has no email address.");
  if (!file || file.size === 0) throw new HttpError(400, "Upload your PAN card (demo) PDF.");
  if (file.size > 2 * 1024 * 1024) throw new HttpError(400, "That file is too large for a PAN card (demo).");

  const { ok, checks } = await compareWithLocker(profile.id, new Uint8Array(await file.arrayBuffer()));
  if (!ok) {
    await logCall({ actor_id: profile.id, action: "paymentPinResetDocRejected", status: "reverted" });
    return { status: "mismatch" as const, checks };
  }

  const code = await issueOtp(profile.email, "pin");
  // Demo addresses (@trustlend.demo) can't receive mail, so for them the code is shown on screen instead.
  if (isDemoMail(profile.email)) return { status: "sent" as const, checks, demoCode: code, email: profile.email };
  await sendEmail({ to: profile.email, ...otpEmail(profile.full_name ?? "", code, "pin") });
  return { status: "sent" as const, checks, email: profile.email, resendInSec: RESEND_COOLDOWN_MS / 1000 };
}

export async function verifyPinCode(profile: Profile, code: unknown) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) throw new HttpError(400, "Enter the 6-digit code.");
  await checkOtp(profile.email ?? "", code, "pin");
  const exp = Date.now() + TICKET_TTL_MS;
  (await cookies()).set(TICKET, `${exp}.${sign(profile.id, exp)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/pin",
    maxAge: TICKET_TTL_MS / 1000,
  });
  return { ok: true };
}

export async function finishPinReset(profile: Profile, body: { pin?: unknown; pin2?: unknown; confirm?: unknown }) {
  const store = await cookies();
  const [expStr, sig] = (store.get(TICKET)?.value ?? "").split(".");
  const exp = Number(expStr);
  const expected = exp ? sign(profile.id, exp) : "";
  if (
    !exp ||
    Date.now() > exp ||
    !sig ||
    sig.length !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    throw new HttpError(401, "Your verification expired. Start again from step 1.");

  const pin = String(body.pin ?? "");
  if (!/^\d{4}$/.test(pin)) throw new HttpError(400, "The new PIN must be 4 digits.");
  if (/^(\d)\1{3}$/.test(pin) || ["1234", "4321", "0123"].includes(pin))
    throw new HttpError(400, "That PIN is too easy to guess. Pick another one.");
  if (pin !== String(body.pin2 ?? "")) throw new HttpError(400, "The two PINs don't match.");
  if (String(body.confirm ?? "").trim() !== "CONFIRM")
    throw new HttpError(400, "Type CONFIRM in capitals to continue.");

  const hash = mac("pin", profile.id, pin);
  if (profile.pin_hash && hash === profile.pin_hash)
    throw new HttpError(400, "That's your current PIN. Choose a new one.");

  const { error } = await createAdminClient().from("profiles").update({ pin_hash: hash }).eq("id", profile.id);
  if (error) throw new HttpError(500, error.message);
  store.delete({ name: TICKET, path: "/api/auth/pin" });

  await logCall({ actor_id: profile.id, action: "paymentPinReset", status: "success" });
  await pushNotice(profile.id, {
    kind: "info",
    title: "Payment PIN changed",
    body: "Your payment PIN was reset after PAN card, email code and CONFIRM checks.",
    href: "/account",
  });
  await mailUser(
    profile.id,
    "Your payment PIN was changed",
    "Your TrustLend payment PIN was just changed. If this wasn't you, contact support right away.",
  );
  return { ok: true };
}
