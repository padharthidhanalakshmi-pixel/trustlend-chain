import { after } from "next/server";
import { handler, ok } from "@/server/http";
import { emailLockerId, fetchDetails } from "@/server/locker";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

// "Fetch details": claims the demo PAN, locks the bureau record its digits point to and emails the sealed PAN card.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const result = await fetchDetails(profile.id, await req.json());
  if (result.emailed) after(() => emailLockerId(profile.id).catch(e => console.error("locker email", e)));
  return ok({ ...result, email: profile.email });
});
