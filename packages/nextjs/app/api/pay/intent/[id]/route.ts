import { handler, ok } from "@/server/http";
import { intentForPhone, intentStatus } from "@/server/payIntents";
import { requireRole } from "@/server/roles";

type Ctx = { params: Promise<{ id: string }> };

// With ?t=<token>: what the phone shows (no login). Without: the owner's status poll.
export const GET = handler(async (req: Request, { params }: Ctx) => {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("t");
  if (token) return ok(await intentForPhone(id, token));
  const { profile } = await requireRole("borrower");
  return ok(await intentStatus(profile, id));
});
