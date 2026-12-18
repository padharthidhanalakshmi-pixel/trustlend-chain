import Link from "next/link";
import { after } from "next/server";
import CustomerHome from "@/components/app/CustomerHome";
import RemindersCard from "@/components/app/RemindersCard";
import PageHeader from "@/components/dashboard/PageHeader";
import LoanTable from "@/components/lend/LoanTable";
import { Card, Empty, Stat, dateTime, inr } from "@/components/lend/ui";
import { relayerBalance } from "@/server/chain";
import { ensureParty } from "@/server/identity";
import { listLoans } from "@/server/loans";
import { displayName, getSession } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import type { LedgerKind, Loan, Profile } from "@/types/app";
import { BadgeCheck, Bell, CircleDollarSign, Files, Gauge, Hourglass, ShieldCheck, Users, Wallet } from "lucide-react";

export const metadata = { title: "Overview" };

const ALERT_TEXT: Record<LedgerKind, string> = {
  applied: "Application submitted",
  risk_assessed: "AI risk assessment completed",
  approved: "Loan approved",
  rejected: "Loan rejected",
  agreement_stored: "Agreement stored on IPFS",
  disbursed: "Funds disbursed",
  repaid: "Repayment received",
  document_stored: "Document uploaded to IPFS",
};

export default async function Overview() {
  const session = await getSession();
  const profile = session!.profile;
  if (!profile.onchain_registered) after(() => ensureParty(profile).catch(console.error));
  if (profile.role === "borrower") return <CustomerHome name={displayName(profile)} />;

  const loans = await listLoans(profile);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const ids = loans.map(l => l.id);
  const { data: recent } = ids.length
    ? await createAdminClient()
        .from("ledger_events")
        .select("id,loan_id,kind,created_at,onchain_status")
        .in("loan_id", ids.slice(0, 200))
        .order("created_at", { ascending: false })
        .limit(8)
    : { data: [] };
  const refOf = Object.fromEntries(loans.map(l => [l.id, l.ref]));

  return (
    <>
      <PageHeader title={`${greet}, ${displayName(profile)} 👋`} subtitle={SUBTITLE[profile.role]} />
      <div className="space-y-6">
        <Stats profile={profile} loans={loans} />
        <Pipeline loans={loans} />
        {profile.role === "admin" && <KycPending />}
        {profile.role === "admin" && <RemindersCard />}
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Card
            title={TABLE_TITLE[profile.role]}
            action={
              <Link href="/loans" className="text-sm font-bold text-ocean hover:underline">
                View all
              </Link>
            }
          >
            <LoanTable loans={tableRows(profile, loans).slice(0, 6)} role={profile.role} empty="Nothing here yet." />
          </Card>
          <Card title="Alerts" subtitle="Latest events on your loans" action={<Bell className="size-4 text-ocean" />}>
            {recent?.length ? (
              <ul className="space-y-3">
                {recent.map(e => (
                  <li key={e.id}>
                    <Link href={`/loans/${e.loan_id}`} className="flex items-start gap-3 rounded-xl p-2 hover:bg-paper">
                      <span className="mt-1.5 size-2 shrink-0 rounded-full bg-gradient-to-br from-ocean to-steel" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-ink">{ALERT_TEXT[e.kind as LedgerKind]}</p>
                        <p className="text-xs text-ink/45">
                          <span className="font-mono">{refOf[e.loan_id]}</span> · {dateTime(e.created_at)} ·{" "}
                          {e.onchain_status === "confirmed" ? "on-chain ✓" : e.onchain_status}
                        </p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No activity yet.</Empty>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

const SUBTITLE = {
  borrower: "Track your applications, AI risk results and repayments.",
  lender: "Review applications with explainable AI risk scores and manage your portfolio.",
  admin: "Manage users, loan products and platform activity.",
  auditor: "Verify that every recorded loan event is intact and anchored on-chain.",
} as const;

const TABLE_TITLE = {
  borrower: "My loans",
  lender: "Applications awaiting review",
  admin: "Recent loans",
  auditor: "Recent loans",
} as const;

function tableRows(profile: Profile, loans: Loan[]) {
  if (profile.role !== "lender") return loans;
  const queue = loans.filter(l => l.status === "assessed");
  return queue.length ? queue : loans;
}

async function Stats({ profile, loans }: { profile: Profile; loans: Loan[] }) {
  const sum = (ls: Loan[], f: (l: Loan) => number) => ls.reduce((a, l) => a + f(l), 0);

  if (profile.role === "borrower") {
    const active = loans.filter(l => l.status === "disbursed");
    const outstanding = sum(active, l => Number(l.total_due) - Number(l.repaid));
    const latest = loans.find(l => l.risk);
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Applications" value={loans.length} icon={<Files className="size-4" />} />
        <Stat label="Active loans" value={active.length} icon={<Wallet className="size-4" />} />
        <Stat label="Outstanding" value={inr(outstanding)} icon={<CircleDollarSign className="size-4" />} />
        <Stat
          label="Latest AI score"
          value={latest?.risk?.score ?? "—"}
          hint={latest?.risk ? `${latest.risk.category} risk` : "Apply to get scored"}
          icon={<Gauge className="size-4" />}
        />
      </div>
    );
  }

  if (profile.role === "lender") {
    const mine = loans.filter(l => l.lender_id === profile.id);
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Awaiting review"
          value={loans.filter(l => l.status === "assessed").length}
          icon={<Hourglass className="size-4" />}
        />
        <Stat
          label="To disburse"
          value={mine.filter(l => l.status === "approved").length}
          icon={<Wallet className="size-4" />}
        />
        <Stat
          label="Disbursed"
          value={inr(
            sum(
              mine.filter(l => ["disbursed", "closed"].includes(l.status)),
              l => Number(l.amount),
            ),
          )}
          icon={<CircleDollarSign className="size-4" />}
        />
        <Stat
          label="Repayments received"
          value={inr(sum(mine, l => Number(l.repaid)))}
          icon={<BadgeCheck className="size-4" />}
        />
      </div>
    );
  }

  const db = createAdminClient();
  const [{ count: users }, { count: events }, eth] = await Promise.all([
    db.from("profiles").select("id", { count: "exact", head: true }),
    db.from("ledger_events").select("id", { count: "exact", head: true }),
    relayerBalance().catch(() => null),
  ]);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Users" value={users ?? 0} icon={<Users className="size-4" />} />
      <Stat
        label="Loans"
        value={loans.length}
        hint={`${inr(sum(loans, l => Number(l.amount)))} requested`}
        icon={<Files className="size-4" />}
      />
      <Stat label="Ledger events" value={events ?? 0} icon={<ShieldCheck className="size-4" />} />
      <Stat
        label="Relayer gas"
        value={eth === null ? "—" : `${eth.toFixed(4)} ETH`}
        hint="Sepolia test ETH paying for on-chain records"
        icon={<Gauge className="size-4" />}
      />
    </div>
  );
}

const PIPE: { key: string; label: string; match: Loan["status"][]; tone: string }[] = [
  { key: "review", label: "Pending decision", match: ["submitted", "assessed"], tone: "text-amber-600" },
  { key: "approved", label: "Approved · to disburse", match: ["approved"], tone: "text-ocean" },
  { key: "active", label: "Active · repaying", match: ["disbursed"], tone: "text-steel" },
  { key: "closed", label: "Closed", match: ["closed"], tone: "text-emerald-600" },
  { key: "rejected", label: "Rejected", match: ["rejected"], tone: "text-red-600" },
];

/** Loan pipeline at a glance: how many loans are pending, approved, repaying, closed or rejected. */
function Pipeline({ loans }: { loans: Loan[] }) {
  const total = loans.length || 1;
  return (
    <div className="panel p-5">
      <p className="mb-4 text-xs font-bold uppercase tracking-wider text-ink/45">Loan pipeline</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {PIPE.map(p => {
          const n = loans.filter(l => p.match.includes(l.status)).length;
          return (
            <Link
              key={p.key}
              href={`/loans?tab=${p.key}`}
              className="rounded-2xl bg-paper p-4 ring-1 ring-mist transition hover:ring-ocean/50"
            >
              <p className={`text-3xl font-black ${p.tone}`}>{n}</p>
              <p className="mt-1 text-xs font-semibold text-ink/55">{p.label}</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/5">
                <div className="h-full rounded-full bg-current opacity-60" style={{ width: `${(n / total) * 100}%` }} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Admin: identity verifications waiting for review. */
async function KycPending() {
  const { count } = await createAdminClient()
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("kyc_status", "pending");
  if (!count) return null;
  return (
    <Link
      href="/admin/kyc"
      className="flex items-center justify-between rounded-2xl bg-amber-50 p-4 text-sm text-amber-700 ring-1 ring-amber-200 transition hover:ring-amber-500"
    >
      <span>
        <b>{count}</b> identity verification{count === 1 ? "" : "s"} waiting for your review
      </span>
      <span className="font-bold">Review →</span>
    </Link>
  );
}
