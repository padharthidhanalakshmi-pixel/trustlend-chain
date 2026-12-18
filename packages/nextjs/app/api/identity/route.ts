import { after } from "next/server";
import { explorerTx, partyId, readParty, relayerAddress } from "@/server/chain";
import { handler, ok } from "@/server/http";
import { anchorCredential, ensureParty, issueCredential, issuerDid } from "@/server/identity";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;

export const GET = handler(async () => {
  const { profile } = await requireRole();
  if (!profile.onchain_registered) after(() => ensureParty(profile).catch(console.error));
  let onchain = null;
  try {
    onchain = await readParty(partyId(profile.id));
  } catch {
    // chain unreachable; page still renders
  }
  return ok({
    profile,
    partyId: partyId(profile.id),
    issuer: { did: issuerDid(), address: relayerAddress() },
    onchain,
    credentialTxUrl: profile.credential_tx ? explorerTx(profile.credential_tx) : null,
  });
});

// (Re)issues the signed identity credential and anchors its hash on-chain in the background.
export const POST = handler(async () => {
  const { profile } = await requireRole();
  const credential = await issueCredential(profile);
  after(async () => {
    await ensureParty(profile).catch(console.error);
    await anchorCredential(profile, credential).catch(console.error);
  });
  return ok({ credential });
});
