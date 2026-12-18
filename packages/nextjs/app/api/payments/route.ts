import { handler, ok } from "@/server/http";
import { listPayments } from "@/server/payments";
import { requireRole } from "@/server/roles";

export const GET = handler(async () => {
  const { profile } = await requireRole("borrower");
  return ok(await listPayments(profile.id, 200));
});
