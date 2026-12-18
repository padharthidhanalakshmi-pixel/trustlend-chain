import { handler, ok } from "@/server/http";
import { approveIntent } from "@/server/payIntents";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

/** The phone submits the payment PIN. The signed token in the QR link stands in for a login. */
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { t, pin } = await req.json();
  return ok(await approveIntent((await params).id, t, pin));
});
