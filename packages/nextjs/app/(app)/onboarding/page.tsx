import { Suspense } from "react";
import { redirect } from "next/navigation";
import KycWizard from "@/components/app/KycWizard";
import { getSession } from "@/server/roles";

export const metadata = { title: "Verify your identity" };

export default async function OnboardingPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower" || profile.kyc_status === "verified" || profile.kyc_status === "pending")
    redirect("/dashboard");
  return (
    <Suspense>
      <KycWizard />
    </Suspense>
  );
}
