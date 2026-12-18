import { handler, ok } from "@/server/http";
import { listNotices, markRead } from "@/server/notifications";
import { requireRole } from "@/server/roles";

export const GET = handler(async () => {
  const { profile } = await requireRole();
  return ok(await listNotices(profile.id));
});

/** Marks every notice as read (the bell was opened). */
export const POST = handler(async () => {
  const { profile } = await requireRole();
  await markRead(profile.id);
  return ok({ ok: true });
});
