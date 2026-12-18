import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { UsersAdmin } from "@/components/lend/AdminViews";
import { getSession } from "@/server/roles";

export const metadata = { title: "Users & roles" };

export default async function Page() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin") redirect("/dashboard");
  return (
    <>
      <PageHeader title="Users & roles" subtitle="Assign borrower, lender, admin and auditor roles." />
      <UsersAdmin />
    </>
  );
}
