import { buildAgreementPdf } from "./agreement";
import { partyId, readLoan } from "./chain";
import { HttpError } from "./http";
import { logCall } from "./ledger";
import { getLoan } from "./loans";
import { pinFile } from "./pinata";
import { displayName } from "./roles";
import { createAdminClient } from "./supabaseAdmin";
import { gatewayUrl } from "@/lib/utils";
import type { Profile } from "@/types/app";
import { createHash } from "node:crypto";
import "server-only";

/**
 * Attack simulation (admin, and lenders for loans they approved). The user plays a dishonest insider who deletes a loan agreement's record and
 * uploads their own file in its place: the database row and the loan now point to the attacker's file.
 * Verification then shows why that fails: the agreement's IPFS address was written into the LoanManager contract
 * at approval, and nobody can change that, so the file in the database no longer matches the blockchain.
 */

const db = () => createAdminClient();
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

type DocRow = {
  id: string;
  loan_id: string | null;
  kind: string;
  name: string;
  cid: string;
  sha256: string;
  size: number | null;
  mime: string | null;
  tamper_backup: { cid: string; sha256: string; name: string; size: number | null; mime: string | null } | null;
  tampered_at: string | null;
};

export type IntegrityCheck = { label: string; ok: boolean; detail: string };

async function getDoc(id: string, who?: Profile) {
  const { data } = await db().from("documents").select("*, loan:loans(lender_id)").eq("id", id).single();
  if (!data || data.kind !== "agreement" || !data.loan_id) throw new HttpError(404, "Loan agreement not found.");
  // lenders may only attack agreements of loans they approved; admins any
  if (who && who.role !== "admin" && data.loan?.lender_id !== who.id)
    throw new HttpError(404, "Loan agreement not found.");
  return data as DocRow;
}

async function download(cid: string) {
  const res = await fetch(gatewayUrl(cid), { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new HttpError(502, `IPFS gateway returned ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Recent loan agreements to attack. */
export async function listTargets(who: Profile) {
  const { data } = await db()
    .from("documents")
    .select(
      "id, name, cid, tampered_at, created_at, loan:loans!inner(ref, amount, chain_loan_id, lender_id, borrower:profiles!loans_borrower_id_fkey(full_name, email))",
    )
    .eq("kind", "agreement")
    .order("created_at", { ascending: false })
    .limit(25);
  return (data ?? [])
    .filter((d: any) => who.role === "admin" || d.loan?.lender_id === who.id)
    .map((d: any) => ({
      id: d.id as string,
      name: d.name as string,
      cid: d.cid as string,
      tampered: !!d.tampered_at,
      ref: d.loan?.ref as string,
      amount: Number(d.loan?.amount ?? 0),
      borrower: d.loan?.borrower ? displayName(d.loan.borrower) : "—",
      onchain: d.loan?.chain_loan_id != null,
    }));
}

/**
 * Two checks, side by side:
 *  1. Database only: does the file at the stored CID match the stored SHA-256? (the attacker updates both → passes)
 *  2. Blockchain: does the stored CID equal the CID in the smart contract, and is the file byte-identical to the
 *     file at the on-chain CID? (the attacker cannot change the contract → fails)
 */
export async function verifyDocument(id: string, who?: Profile) {
  const doc = await getDoc(id, who);
  const loan = await getLoan(doc.loan_id!);
  if (loan.chain_loan_id == null) throw new HttpError(409, "This loan is not on-chain yet.");

  const [current, onchain] = await Promise.all([download(doc.cid), readLoan(loan.chain_loan_id)]);
  const currentSha = sha(current);
  const chainCid = (onchain.loan as { agreementCid: string }).agreementCid;
  const original = chainCid === doc.cid ? current : await download(chainCid);
  const originalSha = sha(original);

  const dbConsistent = currentSha === doc.sha256;
  const cidMatches = chainCid === doc.cid;
  const bytesMatch = currentSha === originalSha;
  const checks: IntegrityCheck[] = [
    {
      label: "Database check (file ↔ stored fingerprint)",
      ok: dbConsistent,
      detail: dbConsistent
        ? "The file matches the fingerprint saved in the database. An attacker who edits the database updates this too, so it proves nothing on its own."
        : "The file does not match the fingerprint saved in the database.",
    },
    {
      label: "Blockchain check (database ↔ smart contract)",
      ok: cidMatches,
      detail: cidMatches
        ? "The IPFS address in the database is the one written into the LoanManager contract at approval."
        : "The database points to a different file than the one written into the LoanManager contract at approval.",
    },
    {
      label: "Content check (file ↔ original on-chain file)",
      ok: bytesMatch,
      detail: bytesMatch
        ? "Byte-for-byte identical to the original agreement."
        : "The file's content differs from the original agreement anchored on-chain.",
    },
  ];
  return {
    untouched: cidMatches && bytesMatch,
    checks,
    loan: { ref: loan.ref, amount: loan.amount },
    original: { cid: chainCid, sha256: originalSha, url: gatewayUrl(chainCid) },
    current: { cid: doc.cid, sha256: currentSha, name: doc.name, url: gatewayUrl(doc.cid) },
    tampered: !!doc.tampered_at,
  };
}

/** A convincing fake of the agreement: identical layout, but the amount is 10× (₹5,000 → ₹50,000). */
export async function fakeCopy(id: string, who: Profile) {
  const doc = await getDoc(id, who);
  const loan = await getLoan(doc.loan_id!);
  const { data: lender } = loan.lender_id
    ? await db().from("profiles").select("full_name, email").eq("id", loan.lender_id).single()
    : { data: null };
  const { data: approved } = await db()
    .from("ledger_events")
    .select("hash")
    .eq("loan_id", loan.id)
    .eq("kind", "approved")
    .maybeSingle();
  const fake = { ...loan, amount: loan.amount * 10, total_due: loan.total_due ? loan.total_due * 10 : loan.total_due };
  const { bytes } = await buildAgreementPdf(
    fake,
    {
      borrowerName: displayName(loan.borrower ?? { full_name: null, email: null }),
      borrowerParty: partyId(loan.borrower_id),
      lenderName: lender ? displayName(lender) : "Lender",
      lenderParty: loan.lender_id ? partyId(loan.lender_id) : "0x",
    },
    approved?.hash ?? "0x",
  );
  return { name: doc.name, bytes: Buffer.from(bytes) };
}

/** The attack: delete the record's file and put the uploaded one in its place (the original is kept to restore). */
export async function replaceDocument(admin: Profile, id: string, file: File) {
  const doc = await getDoc(id, admin);
  if (file.size === 0 || file.size > 5 * 1024 * 1024) throw new HttpError(400, "Upload a file up to 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pinned = await pinFile(new File([bytes], doc.name, { type: file.type || "application/pdf" }), {
    kind: "attack-simulation",
  });
  const backup = doc.tamper_backup ?? {
    cid: doc.cid,
    sha256: doc.sha256,
    name: doc.name,
    size: doc.size,
    mime: doc.mime,
  };
  await db()
    .from("documents")
    .update({
      cid: pinned.cid,
      sha256: sha(bytes),
      size: pinned.size,
      mime: file.type || "application/pdf",
      tamper_backup: backup,
      tampered_at: new Date().toISOString(),
    })
    .eq("id", id);
  await db().from("loans").update({ agreement_cid: pinned.cid }).eq("id", doc.loan_id!);
  await logCall({ actor_id: admin.id, action: "attackSimulationReplace", args: { document: id }, status: "success" });
  return { cid: pinned.cid };
}

export async function restoreDocument(admin: Profile, id: string) {
  const doc = await getDoc(id, admin);
  if (!doc.tamper_backup) return { restored: false };
  const b = doc.tamper_backup;
  await db()
    .from("documents")
    .update({
      cid: b.cid,
      sha256: b.sha256,
      name: b.name,
      size: b.size,
      mime: b.mime,
      tamper_backup: null,
      tampered_at: null,
    })
    .eq("id", id);
  await db().from("loans").update({ agreement_cid: b.cid }).eq("id", doc.loan_id!);
  await logCall({ actor_id: admin.id, action: "attackSimulationRestore", args: { document: id }, status: "success" });
  return { restored: true };
}
