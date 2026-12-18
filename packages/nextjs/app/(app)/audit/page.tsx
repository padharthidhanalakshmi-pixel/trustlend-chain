import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import AuditTable from "@/components/lend/AuditTable";
import { listLoans } from "@/server/loans";
import { getSession } from "@/server/roles";

export const metadata = { title: "Audit & verify" };

export default async function AuditPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "auditor" && profile.role !== "admin") redirect("/dashboard");
  const loans = await listLoans(profile);
  return (
    <>
      <PageHeader
        title="Audit & verify"
        subtitle="Recompute every hash, check every link, and compare with the hashes stored in the LoanManager contract."
      />
      <AuditTable
        loans={loans.map(l => ({
          id: l.id,
          ref: l.ref,
          status: l.status,
          amount: l.amount,
          borrower: l.borrower?.full_name || l.borrower?.email || "—",
        }))}
      />
    </>
  );
}
