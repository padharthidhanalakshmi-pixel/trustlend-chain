import { fakeCopy } from "@/server/attack";
import { handler } from "@/server/http";
import { requireRole } from "@/server/roles";

type Ctx = { params: Promise<{ id: string }> };

// A convincing fake of the agreement (amount ×10) for the attack demo.
export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("admin", "lender");
  const { name, bytes } = await fakeCopy((await params).id, profile);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="FAKE-${name}"`,
      "Cache-Control": "no-store",
    },
  });
});
