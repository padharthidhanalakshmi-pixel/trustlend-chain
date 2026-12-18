import { fail, handler, ok } from "@/server/http";
import { verifyWalletLink, walletLinkMessage } from "@/server/identity";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import { isAddress } from "viem";

// GET ?address=0x… → the exact message to sign. POST { address, signature } → links the wallet.
export const GET = handler(async (req: Request) => {
  const { profile } = await requireRole();
  const address = new URL(req.url).searchParams.get("address") ?? "";
  if (!isAddress(address)) return fail("Invalid address.");
  return ok({ message: walletLinkMessage(profile.id, address) });
});

export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole();
  const { address, signature } = await req.json();
  if (!isAddress(address)) return fail("Invalid address.");
  if (!(await verifyWalletLink(profile.id, address, signature)))
    return fail("Signature does not match this wallet.", 401);
  await createAdminClient().from("profiles").update({ wallet_address: address }).eq("id", profile.id);
  return ok({ linked: address });
});
