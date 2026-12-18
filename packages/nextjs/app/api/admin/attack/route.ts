import { listTargets } from "@/server/attack";
import { handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";

// Attack simulation (admin, or a lender for loans they approved): loan agreements that can be attacked.
export const GET = handler(async () => {
  const { profile } = await requireRole("admin", "lender");
  return ok(await listTargets(profile));
});
