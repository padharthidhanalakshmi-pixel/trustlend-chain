import { requireUser } from "@/server/auth";
import { fail, handler, ok } from "@/server/http";
import { pinFile, pinJSON } from "@/server/pinata";

// POST multipart: `file` (File) or `json` (JSON string) → { cid, size }
export const POST = handler(async (req: Request) => {
  const { user } = await requireUser();
  const form = await req.formData();
  const file = form.get("file");
  const json = form.get("json");
  if (file instanceof File) return ok(await pinFile(file, { uploader: user.id }));
  if (typeof json === "string") return ok(await pinJSON(JSON.parse(json)));
  return fail("Send `file` or `json`");
});
