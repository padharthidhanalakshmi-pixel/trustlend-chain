import { handler, ok } from "@/server/http";
import { createIntent } from "@/server/payIntents";
import { requireRole } from "@/server/roles";

/** Creates a one-time scan-to-pay request; the client renders its link as a QR code. */
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  return ok(await createIntent(profile, await req.json()), 201);
});
