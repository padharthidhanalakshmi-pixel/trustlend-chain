import { notFound } from "next/navigation";
import LoanDetail from "@/components/lend/LoanDetail";
import { loadForUser } from "@/server/loans";
import { getSession } from "@/server/roles";

export const metadata = { title: "Loan" };

export default async function LoanPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = (await getSession())!;
  const { id } = await params;
  try {
    await loadForUser(profile, id);
  } catch {
    notFound();
  }
  return <LoanDetail id={id} role={profile.role} userId={profile.id} />;
}
