import { fail, handler, ok } from "@/server/http";
import { runReminders, sendSampleReminder } from "@/server/reminders";
import { requireRole } from "@/server/roles";

export const maxDuration = 120;

/** Admin: { sample: true, to, threshold } sends a sample email; otherwise runs the reminder job now. */
export const POST = handler(async (req: Request) => {
  await requireRole("admin");
  const body = await req.json().catch(() => ({}));
  if (body.sample) {
    try {
      return ok(await sendSampleReminder(String(body.to ?? ""), String(body.threshold ?? "1d")));
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  }
  return ok(await runReminders());
});
