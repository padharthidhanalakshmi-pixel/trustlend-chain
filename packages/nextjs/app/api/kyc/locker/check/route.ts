import { HttpError, handler, ok } from "@/server/http";
import { compareWithLocker } from "@/server/locker";
import { requireRole } from "@/server/roles";

// Manual path: checks an uploaded card against the issued one immediately, so a wrong file is refused at once.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const file = (await req.formData()).get("document");
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Choose your PAN card PDF.");
  if (file.size > 5 * 1024 * 1024) throw new HttpError(400, "Document must be under 5 MB.");
  const { ok: match, checks } = await compareWithLocker(profile.id, new Uint8Array(await file.arrayBuffer()));
  return ok({ ok: match, checks });
});
