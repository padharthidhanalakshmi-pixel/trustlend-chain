import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { ProductsAdmin } from "@/components/lend/AdminViews";
import { getSession } from "@/server/roles";

export const metadata = { title: "Loan products" };

export default async function Page() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin") redirect("/dashboard");
  return (
    <>
      <PageHeader title="Loan products" subtitle="Configure the loan products borrowers can apply for." />
      <ProductsAdmin />
    </>
  );
}
