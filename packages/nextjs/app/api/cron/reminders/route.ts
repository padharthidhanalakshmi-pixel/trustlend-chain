import { fail, handler, ok } from "@/server/http";
import { runReminders } from "@/server/reminders";

export const maxDuration = 120;

/** Called every 15 minutes by Supabase pg_cron with `Authorization: Bearer <CRON_SECRET>`. */
export const GET = handler(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return fail("Not allowed.", 401);
  return ok(await runReminders());
});
