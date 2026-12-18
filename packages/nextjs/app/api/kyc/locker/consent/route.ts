import { handler, ok } from "@/server/http";
import { setConsent } from "@/server/locker";
import { requireRole } from "@/server/roles";

// The Allow / Deny buttons on the DigiLocker (demo) consent page.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const { allow } = await req.json();
  return ok(await setConsent(profile.id, allow === true));
});
