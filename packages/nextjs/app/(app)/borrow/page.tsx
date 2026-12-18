import { redirect } from "next/navigation";
import BorrowFlow from "@/components/app/BorrowFlow";
import { getSession } from "@/server/roles";

export const metadata = { title: "Borrow" };

export default async function BorrowPage() {
  const { profile } = (await getSession())!;
  if (profile.role !== "borrower") redirect("/loans");
  return <BorrowFlow />;
}
