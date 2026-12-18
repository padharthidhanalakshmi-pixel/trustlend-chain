import DocumentVault from "@/components/app/DocumentVault";
import PageHeader from "@/components/dashboard/PageHeader";

export const metadata = { title: "Documents on IPFS" };

export default function DocumentsPage() {
  return (
    <>
      <PageHeader
        title="Documents on IPFS"
        subtitle="Every agreement and KYC file, stored by its content fingerprint (CID) and checkable at any time."
      />
      <DocumentVault />
    </>
  );
}
