import { replaceDocument, restoreDocument, verifyDocument } from "@/server/attack";
import { HttpError, handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

// Verify the agreement against the blockchain.
export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("admin", "lender");
  return ok(await verifyDocument((await params).id, profile));
});

// The attack: delete the record's file and upload your own in its place.
export const POST = handler(async (req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("admin", "lender");
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose a file to upload.");
  return ok(await replaceDocument(profile, (await params).id, file));
});

// Restore the original record.
export const DELETE = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole("admin", "lender");
  return ok(await restoreDocument(profile, (await params).id));
});
