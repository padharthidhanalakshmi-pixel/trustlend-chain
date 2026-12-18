import { handler, ok } from "@/server/http";
import { disburse } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("lender");
  return ok(await disburse(profile, (await params).id));
});
