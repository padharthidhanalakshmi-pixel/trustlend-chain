import { redirect } from "next/navigation";
import UserDetailView from "@/components/app/UserDetailView";
import { getSession } from "@/server/roles";

export const metadata = { title: "User details" };

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { profile } = (await getSession())!;
  if (profile.role !== "admin") redirect("/dashboard");
  return <UserDetailView id={(await params).id} />;
}
