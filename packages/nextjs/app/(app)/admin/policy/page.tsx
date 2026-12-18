import { redirect } from "next/navigation";
import { PolicyEditor } from "@/components/app/LoanPolicy";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Credit policy" };

export default async function PolicyAdminPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin") redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="Credit policy"
        subtitle="Set the limit ladder. New customers start on the first step and climb one step per loan repaid on time."
      />
      <PolicyEditor />
    </>
  );
}
