import { handler, ok } from "@/server/http";
import { submitKyc } from "@/server/kyc";
import { requireRole } from "@/server/roles";

export const maxDuration = 60;

export const GET = handler(async () => {
  const { profile } = await requireRole();
  return ok({
    status: profile.kyc_status,
    kyc: profile.kyc,
    finance: profile.finance,
    credit_limit: profile.credit_limit,
  });
});

// Customer submits synthetic KYC: via DigiLocker (demo) — compared with the issuer copy and auto-verified —
// or manually, pinned to IPFS for admin review.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("borrower");
  const result = await submitKyc(profile, await req.formData());
  return ok(result, result.status === "mismatch" ? 200 : 201);
});
