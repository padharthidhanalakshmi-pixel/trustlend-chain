import { redirect } from "next/navigation";
import CreditReport from "@/components/app/CreditReport";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Credit score" };

export default async function CreditPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower") redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="Credit score & history"
        subtitle="How you've borrowed and repaid on TrustLend. Lenders see this when you apply."
      />
      <CreditReport />
    </>
  );
}
