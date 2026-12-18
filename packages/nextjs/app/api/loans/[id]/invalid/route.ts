import { fail, handler, ok } from "@/server/http";
import { INVALID_DEMOS, type InvalidDemo, tryInvalid } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Smart-contract console: dry-runs a deliberately invalid call and returns the on-chain revert reason.
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole();
  const { demo } = await req.json();
  if (!(demo in INVALID_DEMOS)) return fail("Unknown demo.");
  return ok(await tryInvalid(profile, (await params).id, demo as InvalidDemo));
});
