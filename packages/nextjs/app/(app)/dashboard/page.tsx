import Link from "next/link";
import { after } from "next/server";
import PageHeader from "@/components/dashboard/PageHeader";
import LoanTable from "@/components/lend/LoanTable";
import { Card, Empty, Stat, dateTime, inr } from "@/components/lend/ui";
import { relayerBalance } from "@/server/chain";
import { ensureParty } from "@/server/identity";
import { listLoans } from "@/server/loans";
import { displayName, getSession } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import type { LedgerKind, Loan, Profile } from "@/types/app";
import {
  BadgeCheck,
  Bell,
  CircleDollarSign,
  FilePlus2,
  Files,
  Gauge,
  Hourglass,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";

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
      <PageHeader title={`${greet}, ${displayName(profile)} 👋`} subtitle={SUBTITLE[profile.role]}>
        {profile.role === "borrower" && (
          <Link href="/loans/new" className="btn-main">
            <FilePlus2 className="size-4" /> Apply for a loan
          </Link>
        )}
      </PageHeader>
      <div className="space-y-6">
        <Stats profile={profile} loans={loans} />
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Card
            title={TABLE_TITLE[profile.role]}
            action={
              <Link href="/loans" className="text-sm font-bold text-ocean hover:underline">
                View all
              </Link>
            }
          >
            <LoanTable
              loans={tableRows(profile, loans).slice(0, 6)}
              role={profile.role}
              empty={
                profile.role === "borrower" ? (
                  <>
                    No loans yet.{" "}
                    <Link href="/loans/new" className="font-bold text-ocean">
                      Apply for your first loan
                    </Link>
                  </>
                ) : (
                  "Nothing here yet."
                )
              }
            />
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
