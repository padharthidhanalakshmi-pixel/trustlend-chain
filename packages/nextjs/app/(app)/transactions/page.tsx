import { redirect } from "next/navigation";
import TransactionList from "@/components/app/TransactionList";
import PageHeader from "@/components/dashboard/PageHeader";
import { listPayments } from "@/server/payments";
import { getSession } from "@/server/roles";

export const metadata = { title: "Transactions" };

export default async function TransactionsPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower") redirect("/dashboard");
  const payments = await listPayments(profile.id, 200);
  const sum = (dir: "in" | "out") =>
    payments.filter(p => p.direction === dir).reduce((s, p) => s + Number(p.amount), 0);
  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle="Every rupee in and out of your TrustLend account. Tap one for its receipt."
      />
      <div className="mb-6 grid grid-cols-2 gap-4 sm:max-w-md">
        <div className="panel p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink/40">Money in</p>
          <p className="text-xl font-black text-emerald-600">₹{sum("in").toLocaleString("en-IN")}</p>
        </div>
        <div className="panel p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink/40">Paid out</p>
          <p className="text-xl font-black text-navy">₹{sum("out").toLocaleString("en-IN")}</p>
        </div>
      </div>
      <div className="panel p-5">
        <TransactionList payments={payments} />
      </div>
    </>
  );
}
