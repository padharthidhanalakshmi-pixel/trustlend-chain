import { handler, ok } from "@/server/http";
import { emailLockerId, lockerStatus } from "@/server/locker";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

// KYC progress for the signed-in customer (the record itself only after they fetched it) and resending the card.
export const GET = handler(async () => {
  const { profile } = await requireRole("borrower");
  return ok(await lockerStatus(profile.id));
});

export const POST = handler(async () => {
  const { profile } = await requireRole("borrower");
  const { sent } = await emailLockerId(profile.id);
  return ok({ sent, email: profile.email });
});
