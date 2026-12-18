import { HttpError, handler, ok } from "@/server/http";
import { logCall } from "@/server/ledger";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

/** What an insider "fraudster" would change for each event type in the tamper-detection demo. */
function forge(kind: string, payload: Record<string, unknown>) {
  const p = structuredClone(payload) as Record<string, unknown>;
  if (kind === "applied" && typeof p.amount === "number") p.amount = p.amount * 10;
  else if (kind === "risk_assessed") Object.assign(p, { category: "Low", score: 880 });
  else if (kind === "approved") p.rate_bps = 100;
  else if (kind === "repaid" && typeof p.amount === "number") p.amount = p.amount * 10;
  else p.note = "edited after the fact";
  return p;
}

// Auditor/admin demo: directly edits a stored ledger row (bypassing the app), or restores it.
export const POST = handler(async (req: Request) => {
  const { profile } = await requireRole("auditor", "admin");
  const { eventId, action } = await req.json();
  const db = createAdminClient();
  const { data: ev } = await db.from("ledger_events").select("*").eq("id", eventId).single();
  if (!ev) throw new HttpError(404, "Event not found.");

  if (action === "restore") {
    if (!ev.tamper_backup) return ok({ restored: false });
    await db.from("ledger_events").update({ payload: ev.tamper_backup, tamper_backup: null }).eq("id", ev.id);
    return ok({ restored: true });
  }
  if (ev.tamper_backup) throw new HttpError(409, "This event is already tampered. Restore it first.");
  const forged = forge(ev.kind, ev.payload);
  await db.from("ledger_events").update({ payload: forged, tamper_backup: ev.payload }).eq("id", ev.id);
  await logCall({
    loan_id: ev.loan_id,
    actor_id: profile.id,
    action: "tamper-demo",
    args: { seq: ev.seq, kind: ev.kind },
    status: "success",
    error: "Database row edited for the tamper-detection demo",
  });
  return ok({ tampered: true, before: ev.payload, after: forged });
});
