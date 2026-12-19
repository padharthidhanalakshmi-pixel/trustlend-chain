import { handler, ok } from "@/server/http";
import { startPinReset } from "@/server/pinReset";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

// Forgot PIN, steps 1–2: captcha pass + PAN card (demo) upload → emails a 6-digit code if the card matches.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const form = await req.formData();
  const file = form.get("file");
  return ok(await startPinReset(profile, form.get("pass"), file instanceof File ? file : null));
});
