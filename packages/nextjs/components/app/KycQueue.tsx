"use client";

import { useCallback, useEffect, useState } from "react";
import { PanelSkeleton } from "./Loaders";
import { ErrorNote, inr } from "@/components/lend/ui";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { type KycQueueItem, customer } from "@/lib/api";
import { gatewayUrl } from "@/lib/utils";
import { notification } from "@/utils/scaffold-eth";
import { Check, ExternalLink, FileText, Loader2, X } from "lucide-react";

const TABS = [
  { key: "pending", label: "Awaiting review" },
  { key: "verified", label: "Verified" },
  { key: "rejected", label: "Rejected" },
];

export default function KycQueue() {
  const [tab, setTab] = useState("pending");
  const [items, setItems] = useState<KycQueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) setItems(null);
      try {
        setItems(await customer.kycQueue(tab));
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [tab],
  );
  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(() => load(true), 20_000);

  async function review(id: string, decision: "approve" | "reject") {
    setBusy(id + decision);
    try {
      const r = await customer.reviewKyc(id, decision, notes[id] ?? "");
      notification.success(
        decision === "approve"
          ? `Verified — AI credit limit ${inr(r.credit_limit)} (score ${r.credit_score})`
          : "Application rejected",
      );
      load();
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-2xl bg-paper p-1 ring-1 ring-mist sm:w-fit">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-4 py-2 text-sm font-bold ${tab === t.key ? "bg-surface text-navy shadow" : "text-ink/50"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!items ? (
        <PanelSkeleton rows={3} />
      ) : items.length === 0 ? (
        <p className="panel py-12 text-center text-sm text-ink/45">Nothing here.</p>
      ) : (
        items.map(u => (
          <div key={u.id} className="panel space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-extrabold text-navy">{u.kyc?.full_name ?? u.full_name}</p>
                <p className="text-sm text-ink/50">
                  {u.email} · {u.kyc?.city} · {u.kyc?.phone}
                </p>
              </div>
              <p className="text-xs text-ink/45">
                Submitted{" "}
                {u.kyc
                  ? new Date(u.kyc.submitted_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
                  : "—"}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Box k="PAN (demo)" v={u.kyc?.id_number_masked ?? "—"} mono />
              <Box k="Monthly income" v={inr(u.finance?.monthly_income)} />
              <Box k="Existing EMIs" v={inr(u.finance?.existing_emi)} />
              <Box k="Years employed" v={String(u.finance?.employment_years ?? "—")} />
              <Box k="On-time history" v={u.finance ? `${Math.round(u.finance.on_time_ratio * 100)}%` : "—"} />
              <Box k="Savings" v={u.finance ? `${u.finance.savings_months} months` : "—"} />
            </div>
            {u.kyc?.doc && (
              <a
                href={gatewayUrl(u.kyc.doc.cid)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-2xl bg-paper p-3 ring-1 ring-mist hover:bg-ocean/10"
              >
                <FileText className="size-5 text-ocean" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-navy">{u.kyc.doc.name}</span>
                  <span className="block truncate font-mono text-[11px] text-ink/45">IPFS {u.kyc.doc.cid}</span>
                </span>
                <ExternalLink className="size-4 text-ink/40" />
              </a>
            )}
            {tab === "pending" ? (
              <div className="flex flex-wrap gap-2">
                <input
                  className="field min-w-[200px] flex-1"
                  placeholder="Note (required to reject)"
                  value={notes[u.id] ?? ""}
                  onChange={e => setNotes(n => ({ ...n, [u.id]: e.target.value }))}
                />
                <button
                  className="btn-line !py-2.5 text-red-600"
                  disabled={!!busy}
                  onClick={() => review(u.id, "reject")}
                >
                  {busy === u.id + "reject" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}{" "}
                  Reject
                </button>
                <button className="btn-main !py-2.5" disabled={!!busy} onClick={() => review(u.id, "approve")}>
                  {busy === u.id + "approve" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Check className="size-4" />
                  )}{" "}
                  Approve & set limit
                </button>
              </div>
            ) : (
              <p className="text-sm text-ink/60">
                {tab === "verified" ? (
                  <>
                    Credit limit <b className="text-navy">{inr(u.credit_limit)}</b> · score{" "}
                    <b className="text-navy">{u.credit_score}</b>
                  </>
                ) : (
                  <>Reason: {u.kyc?.note || "—"}</>
                )}
              </p>
            )}
          </div>
        ))
      )}
    </div>
  );
}

function Box({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="rounded-xl bg-paper p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-ink/40">{k}</p>
      <p className={`mt-0.5 text-sm font-bold text-navy ${mono ? "font-mono" : ""}`}>{v}</p>
    </div>
  );
}
