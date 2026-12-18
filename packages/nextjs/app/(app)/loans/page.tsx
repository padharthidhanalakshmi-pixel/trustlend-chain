import Link from "next/link";
import PageHeader from "@/components/dashboard/PageHeader";
import LoanTable from "@/components/lend/LoanTable";
import { Card } from "@/components/lend/ui";
import { listLoans } from "@/server/loans";
import { getSession } from "@/server/roles";
import type { LoanStatus } from "@/types/app";
import { FilePlus2 } from "lucide-react";

export const metadata = { title: "Loans" };

const TABS: { key: string; label: string; match: LoanStatus[] }[] = [
  { key: "all", label: "All", match: [] },
  { key: "review", label: "Awaiting decision", match: ["submitted", "assessed"] },
  { key: "approved", label: "Approved", match: ["approved"] },
  { key: "active", label: "Repaying", match: ["disbursed"] },
  { key: "closed", label: "Closed", match: ["closed"] },
  { key: "rejected", label: "Rejected", match: ["rejected"] },
];

export default async function LoansPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { profile } = (await getSession())!;
  const loans = await listLoans(profile);
  const { tab: tabKey } = await searchParams;
  const tab = TABS.find(t => t.key === tabKey) ?? TABS[0];
  const rows = tab.match.length ? loans.filter(l => tab.match.includes(l.status)) : loans;
  const title = profile.role === "borrower" ? "My loans" : profile.role === "lender" ? "Review queue" : "All loans";

  return (
    <>
      <PageHeader
        title={title}
        subtitle={`${loans.length} loan${loans.length === 1 ? "" : "s"} · every event hash-linked and anchored on Ethereum Sepolia`}
      >
        {profile.role === "borrower" && (
          <Link href="/loans/new" className="btn-main">
            <FilePlus2 className="size-4" /> New application
          </Link>
        )}
      </PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(t => {
          const n = t.match.length ? loans.filter(l => t.match.includes(l.status)).length : loans.length;
          return (
            <Link
              key={t.key}
              href={t.key === "all" ? "/loans" : `/loans?tab=${t.key}`}
              className={`rounded-full px-3.5 py-1.5 text-sm font-bold transition ${
                t.key === tab.key
                  ? "bg-gradient-to-r from-ocean/20 to-steel/20 text-ocean ring-1 ring-ocean/40 shadow-[0_0_20px_rgb(242_166_90/0.15)]"
                  : "bg-surface text-ink/55 ring-1 ring-mist hover:text-navy"
              }`}
            >
              {t.label} <span className="opacity-70">{n}</span>
            </Link>
          );
        })}
      </div>
      <Card>
        <LoanTable loans={rows} role={profile.role} empty="No loans in this view." />
      </Card>
    </>
  );
}
