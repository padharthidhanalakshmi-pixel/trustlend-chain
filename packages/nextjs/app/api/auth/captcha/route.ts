import { createCaptcha, createPictureCaptcha } from "@/server/captcha";
import { handler, ok } from "@/server/http";

export const dynamic = "force-dynamic";

// ?kind=picture → the tap-the-pictures captcha shown to customers; default → the digits captcha used by staff.
export const GET = handler(async (req: Request) => {
  const kind = new URL(req.url).searchParams.get("kind");
  const res = ok(kind === "picture" ? createPictureCaptcha() : createCaptcha());
  res.headers.set("Cache-Control", "no-store");
  return res;
});
