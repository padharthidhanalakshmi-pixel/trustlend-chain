import { redirect } from "next/navigation";
import PageHeader from "@/components/dashboard/PageHeader";
import { ActivityAdmin } from "@/components/lend/AdminViews";
import { getSession } from "@/server/roles";

export const metadata = { title: "System activity" };

export default async function Page() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin" && profile.role !== "auditor") redirect("/dashboard");
  return (
    <>
      <PageHeader title="System activity" subtitle="Every ledger event and smart-contract call across the platform." />
      <ActivityAdmin />
    </>
  );
}
