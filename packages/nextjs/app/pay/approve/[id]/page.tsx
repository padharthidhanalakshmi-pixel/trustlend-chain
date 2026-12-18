import PhoneApprove from "@/components/app/PhoneApprove";

export const metadata = { title: "Approve payment" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> };

/** Opened on the customer's phone by scanning the QR shown at checkout. No login: the link is signed. */
export default async function ApprovePage({ params, searchParams }: Props) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  return <PhoneApprove id={id} token={t ?? ""} />;
}
