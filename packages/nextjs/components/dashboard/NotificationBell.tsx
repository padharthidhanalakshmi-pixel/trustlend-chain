"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { announceRefresh, useAutoRefresh } from "@/hooks/useAutoRefresh";
import { customer } from "@/lib/api";
import type { Notice, NoticeKind } from "@/server/notifications";
import { BadgeCheck, Banknote, Bell, FileText, Info, TrendingUp } from "lucide-react";

const ICON: Record<NoticeKind, { icon: typeof Bell; tone: string }> = {
  loan: { icon: FileText, tone: "bg-ocean/10 text-ocean" },
  payment: { icon: Banknote, tone: "bg-emerald-50 text-emerald-700" },
  kyc: { icon: BadgeCheck, tone: "bg-sky-50 text-sky-700" },
  limit: { icon: TrendingUp, tone: "bg-amber-50 text-amber-700" },
  info: { icon: Info, tone: "bg-paper text-ink/60" },
};

const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/**
 * Header bell. Polls for new notices; when one arrives it refreshes the page data,
 * so a lender's approval or an admin's KYC decision shows up without reloading.
 */
export default function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const newest = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await customer.notices();
      const top = r.items[0]?.id ?? 0;
      if (newest.current !== null && top > newest.current) {
        router.refresh();
        announceRefresh();
      }
      newest.current = top;
      setItems(r.items);
      setUnread(r.unread);
    } catch {
      // signed out or offline: keep the last list
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);
  useAutoRefresh(load, 10_000);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function toggle() {
    setOpen(o => !o);
    if (!open && unread) {
      setUnread(0);
      customer.readNotices().catch(() => undefined);
    }
  }

  return (
    <div ref={box} className="relative">
      <button
        onClick={toggle}
        className="relative grid size-10 place-items-center rounded-xl text-ink/60 ring-1 ring-mist transition hover:bg-paper hover:text-navy"
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
      >
        <Bell className={`size-[18px] ${unread ? "animate-wiggle" : ""}`} />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-12 z-50 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl bg-surface shadow-2xl ring-1 ring-mist">
          <div className="flex items-center justify-between border-b border-mist px-4 py-3">
            <p className="font-extrabold text-navy">Notifications</p>
            <span className="text-[11px] text-ink/40">Live · updates every 10 s</span>
          </div>
          <div className="max-h-[26rem] overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-ink/45">
                Nothing yet. Approvals, payments and limit changes will appear here.
              </p>
            ) : (
              items.map(n => {
                const k = ICON[n.kind] ?? ICON.info;
                const body = (
                  <div className={`flex gap-3 px-4 py-3 transition hover:bg-paper ${n.read_at ? "" : "bg-ocean/5"}`}>
                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${k.tone}`}>
                      <k.icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-navy">{n.title}</p>
                      {n.body && <p className="mt-0.5 text-xs leading-relaxed text-ink/55">{n.body}</p>}
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-ink/35">
                        {ago(n.created_at)}
                      </p>
                    </div>
                    {!n.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-ocean" />}
                  </div>
                );
                return n.href ? (
                  <Link key={n.id} href={n.href} onClick={() => setOpen(false)} className="block">
                    {body}
                  </Link>
                ) : (
                  <div key={n.id}>{body}</div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
