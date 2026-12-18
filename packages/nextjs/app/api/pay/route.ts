import { handler, ok } from "@/server/http";
import { pay } from "@/server/payments";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;

// Sandbox checkout: PIN check → simulated bank/UPI/card funding → repayment enforced by the contract.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  return ok(await pay(profile, await req.json()), 201);
});
