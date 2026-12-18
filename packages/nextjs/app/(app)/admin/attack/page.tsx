import { redirect } from "next/navigation";
import AttackLab from "@/components/app/AttackLab";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Attack simulation" };

export default async function AttackPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin" && profile.role !== "lender") redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="Attack simulation"
        subtitle="Play a dishonest insider: delete a loan agreement's record and upload your own file. Then watch the blockchain catch it."
      />
      <AttackLab />
    </>
  );
}
