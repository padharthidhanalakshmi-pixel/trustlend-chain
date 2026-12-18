import { after } from "next/server";
import { handler, ok } from "@/server/http";
import { ensureParty } from "@/server/identity";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;

// Current user + role. Also registers the user's role on-chain in the background on first visit.
export const GET = handler(async () => {
  const { profile } = await requireRole();
  if (!profile.onchain_registered) after(() => ensureParty(profile).catch(console.error));
  return ok(profile);
});
