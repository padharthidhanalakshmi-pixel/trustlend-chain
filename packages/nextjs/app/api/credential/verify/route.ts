import { fail, handler, ok } from "@/server/http";
import { verifyCredential } from "@/server/identity";
import type { IdentityCredential } from "@/types/app";

// Public: anyone holding a TrustLend credential can check it (no login needed).
export const POST = handler(async (req: Request) => {
  const body = await req.json().catch(() => null);
  const c = (body?.credential ?? body) as IdentityCredential | null;
  if (!c?.proof?.proofValue || !c.credentialSubject?.id) return fail("Paste a TrustLend credential JSON.");
  return ok(await verifyCredential(c));
});
