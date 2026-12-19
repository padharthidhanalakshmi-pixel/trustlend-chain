import {
  checkDigitCaptcha,
  checkPictureCaptcha,
  createCaptcha,
  createPictureCaptcha,
  issuePass,
} from "@/server/captcha";
import { fail, handler, ok } from "@/server/http";

export const dynamic = "force-dynamic";

// GET ?kind=picture → the tap-the-pictures challenge for customers; default → the digits challenge for staff.
export const GET = handler(async (req: Request) => {
  const kind = new URL(req.url).searchParams.get("kind");
  const res = ok(kind === "picture" ? createPictureCaptcha() : createCaptcha());
  res.headers.set("Cache-Control", "no-store");
  return res;
});

// POST { token, picks } or { token, answer } → a 2-minute pass for the login form.
export const POST = handler(async (req: Request) => {
  const { token, picks, answer } = await req.json();
  if (Array.isArray(picks)) {
    if (!checkPictureCaptcha(token, picks)) return fail("Please try again.", 400);
    return ok(issuePass("picture"));
  }
  if (!checkDigitCaptcha(token, answer)) return fail("Those digits didn't match. Try again.", 400);
  return ok(issuePass("digits"));
});
