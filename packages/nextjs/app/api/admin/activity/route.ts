import { relayerAddress, relayerBalance } from "@/server/chain";
import { handler, ok } from "@/server/http";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

// System activity for admins/auditors: latest ledger events + contract calls + relayer health.
export const GET = handler(async () => {
  await requireRole("admin", "auditor");
  const db = createAdminClient();
  const [events, calls, balance] = await Promise.all([
    db
      .from("ledger_events")
      .select("id,loan_id,seq,kind,actor_role,hash,tx_hash,onchain_status,created_at,loan:loans(ref)")
      .order("created_at", { ascending: false })
      .limit(40),
    db.from("contract_calls").select("*, loan:loans(ref)").order("created_at", { ascending: false }).limit(40),
    relayerBalance().catch(() => null),
  ]);
  return ok({
    events: events.data ?? [],
    calls: calls.data ?? [],
    relayer: { address: relayerAddress(), eth: balance },
  });
});
