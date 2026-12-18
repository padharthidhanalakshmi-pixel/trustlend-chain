import { handler, ok } from "@/server/http";
import { listEvents, retryFailed, syncLoan } from "@/server/ledger";
import { loadForUser } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Anchors any pending ledger events on-chain (also runs automatically after each action).
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole();
  const loan = await loadForUser(profile, (await params).id);
  if (new URL(req.url).searchParams.get("retry") === "1" && profile.role === "admin") await retryFailed(loan.id);
  await syncLoan(loan.id);
  return ok({ events: await listEvents(loan.id) });
});
