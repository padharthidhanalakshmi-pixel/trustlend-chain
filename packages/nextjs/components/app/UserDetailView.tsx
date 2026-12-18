"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PanelSkeleton } from "./Loaders";
import TransactionList from "./TransactionList";
import { RoleChip } from "@/components/dashboard/Sidebar";
import LoanTable from "@/components/lend/LoanTable";
import { Card, ErrorNote, dateTime, inr } from "@/components/lend/ui";
import { type UserDetail, api } from "@/lib/api";
import type { Loan } from "@/types/app";
import { notification } from "@/utils/scaffold-eth";
import { ArrowLeft, Ban, Loader2, ShieldCheck } from "lucide-react";

/** Admin view of one user: identity, KYC, credit line, loans (as borrower and lender), payments, block / unblock. */
export default function UserDetailView({ id }: { id: string }) {
  const [d, setD] = useState<UserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      api.admin
        .user(id)
        .then(setD)
        .catch(e => setError(e instanceof Error ? e.message : String(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function toggle(block: boolean) {
    setBusy(true);
    try {
      await api.admin.block(id, block, reason);
      notification.success(block ? "Account blocked — the user is signed out everywhere" : "Account unblocked");
      setReason("");
      load();
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!d) return <PanelSkeleton rows={5} />;
  const p = d.profile;
  const kyc = p.kyc as { id_number_masked?: string; doc?: { cid?: string } } | null;

  return (
    <div className="space-y-6">
      <Link
        href="/admin/users"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink/55 hover:text-ocean"
      >
        <ArrowLeft className="size-4" /> All users
      </Link>

      <div className="panel flex flex-wrap items-center gap-5 p-6">
        <span className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-ocean to-steel text-2xl font-bold uppercase text-white">
          {(p.full_name || p.email || "?").charAt(0)}
        </span>
        <div className="min-w-48 flex-1">
          <p className="text-2xl font-bold text-navy">{p.full_name || "—"}</p>
          <p className="text-sm text-ink/55">{p.email}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <RoleChip role={p.role} />
            {p.blocked ? (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-extrabold uppercase text-red-700">
                Blocked
              </span>
            ) : (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold uppercase text-emerald-700">
                Active
              </span>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
          <dt className="text-ink/50">Joined</dt>
          <dd className="text-navy">{dateTime(p.created_at)}</dd>
          <dt className="text-ink/50">Last sign-in</dt>
          <dd className="text-navy">{d.last_sign_in_at ? dateTime(d.last_sign_in_at) : "—"}</dd>
          <dt className="text-ink/50">On-chain identity</dt>
          <dd className="text-navy">{p.onchain_registered ? "registered ✓" : "not yet"}</dd>
        </dl>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Identity & KYC">
          <Rows
            rows={[
              ["KYC status", p.kyc_status ?? "none"],
              ["Mobile", p.phone ?? "—"],
              ["City", p.city ?? "—"],
              ["PAN (demo)", kyc?.id_number_masked ?? "—"],
            ]}
          />
          {kyc?.doc?.cid && (
            <p className="mt-3 truncate font-mono text-[11px] text-ink/45" title={kyc.doc.cid}>
              KYC document CID {kyc.doc.cid}
            </p>
          )}
        </Card>
        <Card title="Credit line">
          <Rows
            rows={[
              ["Limit", p.credit_limit ? inr(Number(p.credit_limit)) : "—"],
              ["Ladder step", p.role === "borrower" ? String(Number(p.limit_tier ?? 0) + 1) : "—"],
              ["AI score", p.credit_score ? String(p.credit_score) : "—"],
              ["On-time ratio", d.stats.on_time_ratio == null ? "—" : `${Math.round(d.stats.on_time_ratio * 100)}%`],
            ]}
          />
        </Card>
        <Card title="Repayment history">
          <Rows
            rows={[
              ["Loans", String(d.stats.loans_total)],
              ["Active / closed", `${d.stats.loans_active} / ${d.stats.loans_closed}`],
              ["Borrowed", inr(Number(d.stats.borrowed_total))],
              ["Repaid", inr(Number(d.stats.repaid_total))],
            ]}
          />
        </Card>
      </div>

      {d.loans.length > 0 && (
        <Card title={`Loans as borrower (${d.loans.length})`}>
          <LoanTable loans={d.loans as Loan[]} role="admin" empty="" />
        </Card>
      )}
      {d.lent.length > 0 && (
        <Card title={`Loans decided as lender (${d.lent.length})`}>
          <LoanTable loans={d.lent as Loan[]} role="admin" empty="" />
        </Card>
      )}
      {d.payments.length > 0 && (
        <Card title="Payments">
          <TransactionList payments={d.payments} />
        </Card>
      )}

      <Card title={p.blocked ? "Account blocked" : "Block this account"}>
        {p.blocked ? (
          <div className="space-y-3">
            <p className="text-sm text-ink/60">
              Blocked {p.blocked_at ? dateTime(p.blocked_at) : ""} · Reason:{" "}
              <b className="text-navy">{p.blocked_reason}</b>
            </p>
            <button className="btn-main" disabled={busy} onClick={() => toggle(false)}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Unblock account
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink/55">
              A blocked user can&apos;t log in, and any open session stops working immediately. Their loans and ledger
              records are kept.
            </p>
            <input
              className="field"
              placeholder="Reason (e.g. suspected duplicate identity)"
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
            <button
              className="btn-line !border-red-500/50 !text-red-600 hover:!bg-red-50"
              disabled={busy || reason.trim().length < 3}
              onClick={() => toggle(true)}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Ban className="size-4" />} Block account
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-mist text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 py-2">
          <dt className="text-ink/50">{k}</dt>
          <dd className="text-right font-semibold capitalize text-navy">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
