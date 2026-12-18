import { partyId, readParty, send } from "@/server/chain";
import { HttpError, handler, ok } from "@/server/http";
import { ensureParty } from "@/server/identity";
import { logCall } from "@/server/ledger";
import { requireRole } from "@/server/roles";

export const maxDuration = 300;
const TOP_UP = 10_000;

// On-chain demo-credit balance for the signed-in user.
export const GET = handler(async () => {
  const { profile } = await requireRole();
  const party = await readParty(partyId(profile.id));
  return ok({ balance: party.balance, registered: party.role !== 0 });
});

// Borrowers can top up demo credits (e.g. to cover interest) — test units only, never real money.
export const POST = handler(async () => {
  const { profile } = await requireRole("borrower", "lender");
  await ensureParty(profile);
  const party = await readParty(partyId(profile.id));
  if (party.balance > 2_000_000) throw new HttpError(400, "You already have plenty of demo credits.");
  const { hash } = await send("mintCredits", [partyId(profile.id), BigInt(TOP_UP)]);
  await logCall({
    actor_id: profile.id,
    action: "mintCredits",
    args: { amount: TOP_UP },
    status: "success",
    tx_hash: hash,
  });
  return ok({ balance: party.balance + TOP_UP, tx: hash });
});
