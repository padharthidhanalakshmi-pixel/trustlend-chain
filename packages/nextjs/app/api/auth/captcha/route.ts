import { createCaptcha } from "@/server/captcha";
import { handler, ok } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = handler(async () => {
  const res = ok(createCaptcha());
  res.headers.set("Cache-Control", "no-store");
  return res;
});
