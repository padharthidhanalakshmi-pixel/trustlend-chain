import { handler, ok } from "@/server/http";
import { finishPinReset } from "@/server/pinReset";
import { requireRole } from "@/server/roles";

// Forgot PIN, step 4: new PIN twice + "CONFIRM".
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  return ok(await finishPinReset(profile, await req.json()));
});
