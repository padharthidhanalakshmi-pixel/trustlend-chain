import { handler, ok } from "@/server/http";
import { repay } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("borrower");
  const { amount } = await req.json();
  return ok(await repay(profile, (await params).id, amount));
});
