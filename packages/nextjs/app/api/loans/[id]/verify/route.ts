import { handler, ok } from "@/server/http";
import { verifyLoan } from "@/server/ledger";
import { loadForUser } from "@/server/loans";
import { requireRole } from "@/server/roles";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole();
  const loan = await loadForUser(profile, (await params).id);
  return ok(await verifyLoan(loan.id));
});
