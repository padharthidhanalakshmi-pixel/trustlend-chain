import { redirect } from "next/navigation";
import KycQueue from "@/components/app/KycQueue";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "KYC review" };

export default async function KycPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin") redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="KYC review"
        subtitle="Check each customer's synthetic ID and document. Approving runs the AI model to set their credit limit and issues their on-chain identity credential."
      />
      <KycQueue />
    </>
  );
}
