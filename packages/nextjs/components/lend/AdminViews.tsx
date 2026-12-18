"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, Empty, ErrorNote, dateTime, inr, shortHash } from "./ui";
import { RoleChip } from "@/components/dashboard/Sidebar";
import { api } from "@/lib/api";
import { explorerAddressUrl, explorerTxUrl } from "@/lib/utils";
import type { LoanProduct, Profile, Role } from "@/types/app";
import { CheckCircle2, ExternalLink, Loader2, Plus, Save, XCircle } from "lucide-react";
import { notification } from "~~/utils/scaffold-eth";

function useLoad<T>(fn: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      fn()
        .then(setData)
        .catch(e => setError(e.message)),
    [fn],
  );
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, load };
}

// ───────────── users ─────────────
type UserRow = Profile & { created_at: string; kyc_status?: string; credit_limit?: number | null; blocked?: boolean };

export function UsersAdmin() {
  const { data, error, load } = useLoad(api.admin.users);
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | Role | "blocked">("all");

  async function setRole(id: string, role: Role) {
    setBusy(id);
    try {
      await api.admin.setRole(id, role);
      notification.success("Role updated — re-registering on-chain");
      load();
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const rows = ((data ?? []) as UserRow[]).filter(
    u =>
      (filter === "all" || (filter === "blocked" ? u.blocked : u.role === filter)) &&
      `${u.full_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <Card
      title={`${data?.length ?? "…"} users`}
      subtitle="Open a user to see their details and loans, change their role, or block the account."
      action={
        <input
          className="field !w-56 !py-1.5"
          placeholder="Search name or email"
          value={q}
          onChange={e => setQ(e.target.value)}
        />
      }
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {(["all", "borrower", "lender", "admin", "auditor", "blocked"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1 text-xs font-bold capitalize ring-1 ${filter === f ? "bg-ocean/15 text-ocean ring-ocean" : "text-ink/55 ring-mist"}`}
          >
            {f}
          </button>
        ))}
      </div>
      {!data ? (
        <Loader2 className="mx-auto size-5 animate-spin text-ink/40" />
      ) : rows.length === 0 ? (
        <Empty>No users match.</Empty>
      ) : (
        <ul className="divide-y divide-mist/70">
          {rows.map(u => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-ocean to-steel text-sm font-bold uppercase text-white">
                {(u.full_name || u.email || "?").charAt(0)}
              </span>
              <Link href={`/admin/users/${u.id}`} className="min-w-40 flex-1 hover:underline">
                <p className="text-sm font-bold text-ink">{u.full_name || "—"}</p>
                <p className="text-xs text-ink/45">{u.email}</p>
              </Link>
              <RoleChip role={u.role} />
              {u.blocked ? (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-extrabold uppercase text-red-700">
                  Blocked
                </span>
              ) : u.role === "borrower" ? (
                <span className="text-xs text-ink/50">
                  KYC {u.kyc_status ?? "none"}
                  {u.credit_limit ? ` · limit ${inr(Number(u.credit_limit))}` : ""}
                </span>
              ) : null}
              <select
                className="field !w-32 !py-1.5"
                value={u.role}
                disabled={busy === u.id}
                onChange={e => setRole(u.id, e.target.value as Role)}
              >
                {(["borrower", "lender", "admin", "auditor"] as Role[]).map(r => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <Link href={`/admin/users/${u.id}`} className="btn-line !px-3 !py-1.5 text-xs">
                View
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ───────────── products ─────────────
const BLANK: Partial<LoanProduct> = {
  name: "",
  description: "",
  min_amount: 10000,
  max_amount: 200000,
  max_tenure: 36,
  base_rate_bps: 1200,
  active: true,
};

export function ProductsAdmin() {
  const { data, error, load } = useLoad(api.admin.products);
  const [draft, setDraft] = useState<Partial<LoanProduct> | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(p: Partial<LoanProduct>) {
    setBusy(true);
    try {
      if (p.id) await api.admin.updateProduct(p as LoanProduct);
      else await api.admin.createProduct(p);
      notification.success("Product saved");
      setDraft(null);
      load();
    } catch (e) {
      notification.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  return (
    <div className="space-y-6">
      <Card
        title="Loan products"
        subtitle="Borrowers choose from active products; limits are validated on every application."
        action={
          <button className="btn-main !py-2 text-xs" onClick={() => setDraft({ ...BLANK })}>
            <Plus className="size-3.5" /> New product
          </button>
        }
      >
        {!data ? (
          <Loader2 className="mx-auto size-5 animate-spin text-ink/40" />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {data.map(p => (
              <div key={p.id} className={`rounded-2xl p-4 ring-1 ${p.active ? "ring-mist" : "opacity-60 ring-mist"}`}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-extrabold text-ink">{p.name}</p>
                  <button className="text-xs font-bold text-ocean hover:underline" onClick={() => setDraft(p)}>
                    Edit
                  </button>
                </div>
                <p className="mt-1 text-sm text-ink/55">{p.description}</p>
                <p className="mt-3 text-xs text-ink/60">
                  {inr(p.min_amount)}–{inr(p.max_amount)} · ≤{p.max_tenure} months · base{" "}
                  {(p.base_rate_bps / 100).toFixed(1)}% · {p.active ? "active" : "inactive"}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
      {draft && <ProductForm draft={draft} busy={busy} onSave={save} onCancel={() => setDraft(null)} />}
    </div>
  );
}

function ProductForm({
  draft,
  busy,
  onSave,
  onCancel,
}: {
  draft: Partial<LoanProduct>;
  busy: boolean;
  onSave: (p: Partial<LoanProduct>) => void;
  onCancel: () => void;
}) {
  const [p, setP] = useState(draft);
  const num = (k: keyof LoanProduct) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setP({ ...p, [k]: Number(e.target.value) });
  return (
    <Card title={p.id ? `Edit ${draft.name}` : "New product"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <L label="Name">
          <input className="field" value={p.name ?? ""} onChange={e => setP({ ...p, name: e.target.value })} />
        </L>
        <L label="Description">
          <input
            className="field"
            value={p.description ?? ""}
            onChange={e => setP({ ...p, description: e.target.value })}
          />
        </L>
        <L label="Min amount (₹)">
          <input className="field" type="number" value={p.min_amount} onChange={num("min_amount")} />
        </L>
        <L label="Max amount (₹)">
          <input className="field" type="number" value={p.max_amount} onChange={num("max_amount")} />
        </L>
        <L label="Max tenure (months)">
          <input className="field" type="number" value={p.max_tenure} onChange={num("max_tenure")} />
        </L>
        <L label="Base rate (basis points)">
          <input className="field" type="number" value={p.base_rate_bps} onChange={num("base_rate_bps")} />
        </L>
        <label className="flex items-center gap-2 text-sm font-semibold text-navy">
          <input
            type="checkbox"
            className="checkbox checkbox-sm"
            checked={!!p.active}
            onChange={e => setP({ ...p, active: e.target.checked })}
          />{" "}
          Active
        </label>
      </div>
      <div className="mt-5 flex gap-2">
        <button className="btn-main" disabled={busy || !p.name} onClick={() => onSave(p)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save
        </button>
        <button className="btn-line" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Card>
  );
}

const L = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block space-y-1.5">
    <span className="text-sm font-semibold text-navy">{label}</span>
    {children}
  </label>
);

// ───────────── activity ─────────────
export function ActivityAdmin() {
  const { data, error } = useLoad(api.admin.activity);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loader2 className="mx-auto mt-20 size-6 animate-spin text-ink/40" />;
  const relayerUrl = explorerAddressUrl(data.relayer.address);
  return (
    <div className="space-y-6">
      <Card
        title="Platform relayer"
        subtitle="Submits loan events to the LoanManager contract and pays Sepolia gas, so users never need ETH."
      >
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <a
            href={relayerUrl ?? "#"}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-mono text-xs text-ocean hover:underline"
          >
            {data.relayer.address} <ExternalLink className="size-3" />
          </a>
          <span className="font-bold text-ink">
            {data.relayer.eth === null ? "—" : `${data.relayer.eth.toFixed(4)} Sepolia ETH`}
          </span>
          {data.relayer.eth !== null && data.relayer.eth < 0.02 && (
            <span className="font-semibold text-red-600">Low — top up from a faucet</span>
          )}
        </div>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Ledger events">
          {data.events.length ? (
            <ul className="space-y-2">
              {data.events.map(e => (
                <li key={e.id} className="flex items-center gap-3 rounded-xl bg-paper px-3 py-2 text-xs">
                  <Link href={`/loans/${e.loan_id}`} className="w-20 font-mono font-bold text-ocean hover:underline">
                    {e.loan?.ref}
                  </Link>
                  <span className="flex-1 font-semibold text-ink">{e.kind.replace("_", " ")}</span>
                  <span className="font-mono text-ink/45">{shortHash(e.hash, 4)}</span>
                  <span className={e.onchain_status === "confirmed" ? "text-emerald-600" : "text-ink/45"}>
                    {e.onchain_status}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No events yet.</Empty>
          )}
        </Card>
        <Card title="Contract calls">
          {data.calls.length ? (
            <ul className="space-y-2">
              {data.calls.map(c => {
                const tx = c.tx_hash ? explorerTxUrl(c.tx_hash) : null;
                return (
                  <li key={c.id} className="flex items-start gap-2 rounded-xl bg-paper px-3 py-2 text-xs">
                    {c.status === "success" ? (
                      <CheckCircle2 className="size-4 text-emerald-500" />
                    ) : (
                      <XCircle className="size-4 text-red-500" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-mono font-bold text-ink">
                        {c.action}() {c.loan?.ref && <span className="font-sans text-ink/45">· {c.loan.ref}</span>}
                      </p>
                      {c.error && <p className="text-ink/55">{c.error}</p>}
                      <p className="text-ink/40">{dateTime(c.created_at)}</p>
                    </div>
                    {tx && (
                      <a href={tx} target="_blank" rel="noreferrer" className="text-ocean">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty>No calls yet.</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}
