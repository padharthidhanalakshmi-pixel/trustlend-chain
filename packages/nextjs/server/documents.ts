import { createAdminClient } from "./supabaseAdmin";
import type { DocumentRow, Profile } from "@/types/app";
import "server-only";

export type DocumentItem = DocumentRow & { loan: { ref: string; status: string } | null; owner_name: string | null };

/**
 * Documents a user may see: a borrower sees their own (KYC + their loans' files);
 * lenders see loan files; admins and auditors see everything, including KYC files.
 */
export async function listDocuments(profile: Profile): Promise<DocumentItem[]> {
  const db = createAdminClient();
  let q = db
    .from("documents")
    .select("*, loan:loans(ref, status, borrower_id), owner:profiles!documents_owner_id_fkey(full_name, email)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (profile.role === "borrower") {
    const { data: mine } = await db.from("loans").select("id").eq("borrower_id", profile.id);
    const ids = (mine ?? []).map(l => l.id);
    q = ids.length ? q.or(`owner_id.eq.${profile.id},loan_id.in.(${ids.join(",")})`) : q.eq("owner_id", profile.id);
  } else if (profile.role === "lender") {
    q = q.neq("kind", "kyc");
  }

  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(({ loan, owner, ...d }) => ({
    ...(d as DocumentRow),
    loan: loan ? { ref: loan.ref, status: loan.status } : null,
    owner_name: owner?.full_name || owner?.email?.split("@")[0] || null,
  }));
}

/** Whether this user may open / verify the given document. */
export async function canSeeDocument(profile: Profile, doc: DocumentRow) {
  if (profile.role === "admin" || profile.role === "auditor") return true;
  if (doc.owner_id === profile.id) return true;
  if (doc.kind === "kyc") return false;
  if (!doc.loan_id) return false;
  if (profile.role === "lender") return true;
  const { data } = await createAdminClient().from("loans").select("borrower_id").eq("id", doc.loan_id).single();
  return data?.borrower_id === profile.id;
}
