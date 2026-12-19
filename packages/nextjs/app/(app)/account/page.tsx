import { redirect } from "next/navigation";
import PinReset from "@/components/app/PinReset";
import PageHeader from "@/components/dashboard/PageHeader";
import { getSession } from "@/server/roles";

export const metadata = { title: "Account & security" };

export default async function AccountPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower") redirect("/dashboard");
  return (
    <>
      <PageHeader
        title="Account & security"
        subtitle="Change your payment PIN. It takes four checks: captcha, your PAN card (demo), an email code and typing CONFIRM."
      />
      <div className="grid gap-4">
        <div className="panel grid gap-4 p-6 sm:grid-cols-3">
          <Info label="Name" value={profile.full_name ?? "—"} />
          <Info label="Email" value={profile.email ?? "—"} />
          <Info label="KYC" value={profile.kyc_status.charAt(0).toUpperCase() + profile.kyc_status.slice(1)} />
        </div>
        <PinReset pinSet={Boolean(profile.pin_hash)} />
      </div>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-ink/45">{label}</p>
      <p className="mt-1 truncate font-semibold text-navy">{value}</p>
    </div>
  );
}
