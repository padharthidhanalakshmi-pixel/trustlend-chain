import PageHeader from "@/components/dashboard/PageHeader";
import IdentityView from "@/components/lend/IdentityView";

export const metadata = { title: "Digital identity" };

export default function IdentityPage() {
  return (
    <>
      <PageHeader
        title="Digital identity"
        subtitle="A demo verifiable credential signed by TrustLend and anchored on Ethereum — no real ID documents involved."
      />
      <IdentityView />
    </>
  );
}
