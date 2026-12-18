import { handler, ok } from "@/server/http";
import { customerOverview } from "@/server/overview";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

export const GET = handler(async () => {
  const { profile } = await requireRole("borrower");
  return ok(await customerOverview(profile));
});
