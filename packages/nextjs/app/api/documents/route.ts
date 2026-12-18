import { listDocuments } from "@/server/documents";
import { handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";

export const GET = handler(async () => {
  const { profile } = await requireRole();
  return ok(await listDocuments(profile));
});
