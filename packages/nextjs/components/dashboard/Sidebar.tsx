"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "@/components/Logo";
import type { Role } from "@/types/app";
import {
  Activity,
  BadgeCheck,
  BookOpen,
  BrainCircuit,
  Calculator,
  Files,
  Fingerprint,
  FolderLock,
  Gauge,
  HandCoins,
  House,
  LayoutDashboard,
  type LucideIcon,
  Package,
  ReceiptText,
  ShieldCheck,
  Skull,
  SlidersHorizontal,
  UserCog,
  Users,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };

function navFor(role: Role): { title: string; items: Item[] }[] {
  if (role === "borrower")
    return [
      {
        title: "Money",
        items: [
          { href: "/dashboard", label: "Home", icon: House },
          { href: "/borrow", label: "Borrow", icon: HandCoins },
          { href: "/calculator", label: "Loan calculator", icon: Calculator },
          { href: "/loans", label: "My loans", icon: Files },
          { href: "/transactions", label: "Transactions", icon: ReceiptText },
        ],
      },
      {
        title: "Account",
        items: [
          { href: "/credit", label: "Credit score", icon: Gauge },
          { href: "/identity", label: "Identity & KYC", icon: Fingerprint },
          { href: "/documents", label: "Documents (IPFS)", icon: FolderLock },
          { href: "/policy", label: "Loan policy", icon: BookOpen },
          { href: "/account", label: "Account & security", icon: UserCog },
        ],
      },
    ];
  const loansLabel = role === "lender" ? "Review queue" : "All loans";
  const main: Item[] = [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/loans", label: loansLabel, icon: Files },
  ];
  const trust: Item[] = [
    { href: "/identity", label: "Digital identity", icon: Fingerprint },
    { href: "/documents", label: "Documents (IPFS)", icon: FolderLock },
    { href: "/calculator", label: "Loan calculator", icon: Calculator },
    { href: "/model", label: "AI risk model", icon: BrainCircuit },
    ...(role === "auditor" || role === "admin" ? [{ href: "/audit", label: "Audit & verify", icon: ShieldCheck }] : []),
    ...(role === "lender" ? [{ href: "/admin/attack", label: "Attack simulation", icon: Skull }] : []),
  ];
  const admin: Item[] =
    role === "admin"
      ? [
          { href: "/admin/kyc", label: "KYC review", icon: BadgeCheck },
          { href: "/admin/policy", label: "Credit policy", icon: SlidersHorizontal },
          { href: "/admin/users", label: "Users & roles", icon: Users },
          { href: "/admin/products", label: "Loan products", icon: Package },
          { href: "/admin/activity", label: "System activity", icon: Activity },
          { href: "/admin/attack", label: "Attack simulation", icon: Skull },
        ]
      : role === "auditor"
        ? [{ href: "/admin/activity", label: "System activity", icon: Activity }]
        : [];
  return [
    { title: "Lending", items: main },
    { title: "Trust", items: trust },
    ...(admin.length ? [{ title: role === "admin" ? "Administration" : "Monitoring", items: admin }] : []),
  ];
}

const isActive = (path: string, href: string) =>
  href === "/dashboard" || href === "/loans"
    ? path === href || (href === "/loans" && /^\/loans\/(?!new)/.test(path))
    : path === href || path.startsWith(href + "/");

const ROLE_CHIP: Record<Role, string> = {
  borrower: "bg-ocean/10 text-ocean",
  lender: "bg-emerald-50 text-emerald-700",
  admin: "bg-amber-50 text-amber-700",
  auditor: "bg-sky-50 text-sky-700",
};

export function RoleChip({ role }: { role: Role }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${ROLE_CHIP[role]}`}>
      {role}
    </span>
  );
}

export default function Sidebar({ name, email, role }: { name: string; email: string; role: Role }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-mist bg-space/60 p-4 backdrop-blur-xl lg:flex">
      <div className="px-2 py-2">
        <Logo />
      </div>
      <nav className="mt-8 space-y-6 overflow-y-auto">
        {navFor(role).map(s => (
          <div key={s.title} className="space-y-1">
            <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-widest text-ink/35">{s.title}</p>
            {s.items.map(({ href, label, icon: Icon }) => {
              const active = isActive(path, href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "bg-gradient-to-r from-ocean/20 to-steel/20 text-ocean ring-1 ring-ocean/40 shadow-[0_0_20px_rgb(242_166_90/0.15)]"
                      : "text-ink/55 hover:bg-ocean/10 hover:text-navy"
                  }`}
                >
                  <Icon className="size-4" /> {label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-paper p-3 ring-1 ring-mist">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-ocean to-steel text-sm font-bold uppercase text-white">
          {name.charAt(0)}
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 truncate text-sm font-bold text-navy">
            <span className="truncate">{name}</span>
          </p>
          <p className="truncate text-xs text-ink/45">{email}</p>
          <div className="mt-1">
            <RoleChip role={role} />
          </div>
        </div>
      </div>
    </aside>
  );
}

export function MobileNav({ role }: { role: Role }) {
  const path = usePathname();
  return (
    <div className="lg:hidden">
      <nav className="flex gap-1 overflow-x-auto border-b border-mist bg-space/70 px-4 py-2">
        {navFor(role)
          .flatMap(s => s.items)
          .map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold ${isActive(path, href) ? "bg-ocean/10 text-ocean" : "text-ink/50"}`}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
      </nav>
    </div>
  );
}
