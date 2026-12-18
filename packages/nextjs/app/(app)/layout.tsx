import { redirect } from "next/navigation";
import Logo from "@/components/Logo";
import Scene3D from "@/components/Scene3D";
import SignOutButton from "@/components/SignOutButton";
import NetworkBadge from "@/components/dashboard/NetworkBadge";
import NotificationBell from "@/components/dashboard/NotificationBell";
import Sidebar, { MobileNav, RoleChip } from "@/components/dashboard/Sidebar";
import { displayName, getSession } from "@/server/roles";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { user, profile } = session;
  const name = displayName(profile);

  return (
    <div className="relative flex min-h-screen">
      <Scene3D calm />
      <Sidebar name={name} email={user.email ?? ""} role={profile.role} />
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-mist bg-space/55 px-5 backdrop-blur-xl lg:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <Logo />
            <RoleChip role={profile.role} />
          </div>
          <NetworkBadge />
          <div className="flex items-center gap-2">
            <NotificationBell />
            <SignOutButton />
          </div>
        </header>
        <MobileNav role={profile.role} />
        <main className="mx-auto max-w-6xl p-5 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
