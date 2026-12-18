import { schedule } from "@/server/credit";
import { handler, ok } from "@/server/http";
import { listEvents } from "@/server/ledger";
import { loadForUser } from "@/server/loans";
import { requireRole } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (_req: Request, { params }: Ctx) => {
  const { profile } = await requireRole();
  const loan = await loadForUser(profile, (await params).id);
  const db = createAdminClient();
  const [events, docs, calls, pays] = await Promise.all([
    listEvents(loan.id),
    db.from("documents").select("*").eq("loan_id", loan.id).order("created_at"),
    db.from("contract_calls").select("*").eq("loan_id", loan.id).order("created_at", { ascending: false }).limit(30),
    db.from("payments").select("*").eq("loan_id", loan.id).order("created_at", { ascending: false }),
  ]);
  const repayments = (pays.data ?? []).filter(p => p.kind === "emi" || p.kind === "prepay");
  return ok({
    loan,
    events,
    documents: docs.data ?? [],
    calls: calls.data ?? [],
    payments: pays.data ?? [],
    schedule: schedule(loan, repayments),
  });
});
