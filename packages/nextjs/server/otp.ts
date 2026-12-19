import { cookies } from "next/headers";
import { HttpError } from "./http";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import "server-only";

// Stateless email OTP: the code's HMAC lives in a signed, httpOnly cookie — no DB table needed.
const COOKIE = "signup_otp";
const TTL_MS = 10 * 60 * 1000; // code valid for 10 minutes
export const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;

export type OtpPurpose = "signup" | "reset" | "pin";
type Payload = { email: string; hash: string; exp: number; sentAt: number; attempts: number };

const secret = () => {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error("OTP_SECRET is not set");
  return s;
};
const hmac = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");
const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function encode(p: Payload) {
  const body = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${body}.${hmac(body)}`;
}

function decode(token?: string): Payload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, hmac(body))) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString());
}

async function save(p: Payload) {
  (await cookies()).set(COOKIE, encode(p), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
    maxAge: TTL_MS / 1000,
  });
}

/** Creates a 6-digit code for `email`, stores its hash in a cookie, returns the code (to be emailed). */
export async function issueOtp(email: string, purpose: OtpPurpose = "signup") {
  const current = decode((await cookies()).get(COOKIE)?.value);
  if (current?.email === email && Date.now() - current.sentAt < RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - current.sentAt)) / 1000);
    throw new HttpError(429, `Please wait ${wait}s before requesting a new code.`);
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await save({
    email,
    hash: hmac(`${purpose}:${email}:${code}`),
    exp: Date.now() + TTL_MS,
    sentAt: Date.now(),
    attempts: 0,
  });
  return code;
}

/** Throws OtpError unless `code` matches the last code issued for `email`. Clears the cookie on success. */
export async function checkOtp(email: string, code: string, purpose: OtpPurpose = "signup") {
  const store = await cookies();
  const p = decode(store.get(COOKIE)?.value);
  if (!p || p.email !== email)
    throw new HttpError(400, "No code was requested for this email. Please request a new one.");
  if (Date.now() > p.exp) throw new HttpError(400, "This code has expired. Please request a new one.");
  if (p.attempts >= MAX_ATTEMPTS) throw new HttpError(429, "Too many wrong attempts. Please request a new code.");
  if (!safeEqual(p.hash, hmac(`${purpose}:${email}:${code}`))) {
    await save({ ...p, attempts: p.attempts + 1 });
    const left = MAX_ATTEMPTS - p.attempts - 1;
    throw new HttpError(
      400,
      left > 0
        ? `Incorrect code. ${left} attempt${left === 1 ? "" : "s"} left.`
        : "Too many wrong attempts. Please request a new code.",
    );
  }
  store.delete({ name: COOKIE, path: "/api/auth" });
}
