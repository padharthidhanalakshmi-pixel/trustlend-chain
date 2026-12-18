import LoanPolicy from "@/components/app/LoanPolicy";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Loan policy" };

export default async function PolicyPage() {
  const { profile } = (await getSession())!;
  return (
    <>
      <PageHeader title="Loan policy" subtitle="How your credit limit is set, how it grows, and how repayment works." />
      <LoanPolicy
        tier={profile.role === "borrower" && profile.kyc_status === "verified" ? (profile.limit_tier ?? 0) : undefined}
      />
    </>
  );
}
