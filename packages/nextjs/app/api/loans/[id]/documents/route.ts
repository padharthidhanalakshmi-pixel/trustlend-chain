import { fail, handler, ok } from "@/server/http";
import { addDocument } from "@/server/loans";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Supporting document → IPFS (Pinata) → CID + SHA-256 saved → hash-linked ledger event.
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("borrower", "lender");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) return fail("Attach a file.");
  return ok(await addDocument(profile, (await params).id, file), 201);
});
