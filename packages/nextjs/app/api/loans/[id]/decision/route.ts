import { handler, ok } from "@/server/http";
import { decide } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("lender");
  return ok(await decide(profile, (await params).id, await req.json()));
});
