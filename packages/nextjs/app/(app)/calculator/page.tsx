import EmiCalculator from "@/components/app/EmiCalculator";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Loan calculator" };

export default async function CalculatorPage() {
  const { profile } = (await getSession())!;
  return (
    <>
      <PageHeader
        title="Loan calculator"
        subtitle="See your EMI, total interest and the full repayment schedule before you borrow."
      />
      <EmiCalculator showApply={profile.role === "borrower"} />
    </>
  );
}
