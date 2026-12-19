import { handler, ok } from "@/server/http";
import { verifyPinCode } from "@/server/pinReset";
import { requireRole } from "@/server/roles";

// Forgot PIN, step 3: the emailed code → a 5-minute ticket for step 4.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const { code } = await req.json();
  return ok(await verifyPinCode(profile, code));
});
