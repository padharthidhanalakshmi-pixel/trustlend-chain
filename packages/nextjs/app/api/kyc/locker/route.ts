import { handler, ok } from "@/server/http";
import { emailLockerId, lockerStatus } from "@/server/locker";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

// The signed-in customer's DigiLocker (demo) document: status, and (re)send it by email.
export const GET = handler(async () => {
  const { profile } = await requireRole("borrower");
  return ok(await lockerStatus(profile.id));
});

export const POST = handler(async () => {
  const { profile } = await requireRole("borrower");
  const { sent, row } = await emailLockerId(profile.id);
  return ok({ sent, email: profile.email, doc_number: row.doc_number, full_name: row.full_name });
});
