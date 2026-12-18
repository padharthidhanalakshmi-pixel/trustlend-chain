import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import ApplyForm from "@/components/lend/ApplyForm";
import { getSession } from "@/server/roles";
import { createAdminClient } from "@/server/supabaseAdmin";
import type { LoanProduct } from "@/types/app";

export const metadata = { title: "Apply for a loan" };

export default async function NewLoanPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower") redirect("/loans");
  const { data } = await createAdminClient().from("loan_products").select("*").eq("active", true).order("min_amount");
  return (
    <>
      <PageHeader
        title="Apply for a loan"
        subtitle="Use synthetic sample figures only. Your application is scored by the AI model and every step is recorded on-chain."
      />
      <ApplyForm products={(data ?? []) as LoanProduct[]} />
    </>
  );
}
