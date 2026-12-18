import { createAdminClient } from "./supabaseAdmin";
import type { Role } from "@/types/app";
import "server-only";

export type NoticeKind = "loan" | "payment" | "kyc" | "limit" | "info";
export type Notice = {
  id: number;
  kind: NoticeKind;
  title: string;
  body: string | null;
  href: string | null;
  read_at: string | null;
  created_at: string;
};

type Input = { kind: NoticeKind; title: string; body?: string; href?: string };

/** In-app notice for one or more users. Never throws: a failed notice must not fail the action. */
export async function pushNotice(userIds: string | (string | null | undefined)[], n: Input) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(Boolean) as string[])];
  if (!ids.length) return;
  const { error } = await createAdminClient()
    .from("notifications")
    .insert(ids.map(user_id => ({ user_id, ...n })));
  if (error) console.error("notice", error.message);
}

/** Notice for everyone with a role (e.g. all lenders when a new application arrives). */
export async function pushToRole(role: Role, n: Input) {
  const { data } = await createAdminClient().from("profiles").select("id").eq("role", role);
  await pushNotice(
    (data ?? []).map(p => p.id),
    n,
  );
}

export async function listNotices(userId: string) {
  const { data } = await createAdminClient()
    .from("notifications")
    .select("id, kind, title, body, href, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  const items = (data ?? []) as Notice[];
  return { items, unread: items.filter(n => !n.read_at).length };
}

export async function markRead(userId: string) {
  await createAdminClient()
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
}
