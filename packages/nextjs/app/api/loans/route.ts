import { handler, ok } from "@/server/http";
import { applyForLoan, listLoans } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;

export const GET = handler(async () => {
  const { profile } = await requireRole();
  return ok(await listLoans(profile));
});

// Borrower submits an application → contract rule check → AI risk model → hash-linked ledger.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  return ok(await applyForLoan(profile, await req.json()), 201);
});
