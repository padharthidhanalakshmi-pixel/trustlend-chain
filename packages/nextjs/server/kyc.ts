import { after } from "next/server";
import { applicantFor, creditHistory, creditLine, getPolicy, limitFor } from "./credit";
import { mailUser } from "./email";
import { HttpError } from "./http";
import { anchorCredential, ensureParty, issueCredential } from "./identity";
import { logCall } from "./ledger";
import { type LockerCheck, compareWithLocker, issuedCard, lockerRecord } from "./locker";
import { pushNotice, pushToRole } from "./notifications";
import { pinFile } from "./pinata";
import { createAdminClient } from "./supabaseAdmin";
import type { FinanceProfile, KycRecord, Profile } from "@/types/app";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import "server-only";

const db = () => createAdminClient();
const secret = () => {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error("OTP_SECRET is not set");
  return s;
};
export const mac = (purpose: string, userId: string, value: string) =>
  createHmac("sha256", secret()).update(`${purpose}:${userId}:${value}`).digest("base64url");

/**
 * Synthetic demo PAN only: "DEMO" + 8 digits. Real Aadhaar / PAN formats are refused on purpose
 * (the platform must not collect real identity numbers).
 */
const DEMO_ID = /^DEMO\d{8}$/;
const REAL_LOOKING = [/^\d{12}$/, /^[A-Z]{5}\d{4}[A-Z]$/];

const FINANCE_RANGES: Record<keyof FinanceProfile, [number, number]> = {
  monthly_income: [5_000, 1_000_000],
  existing_emi: [0, 1_000_000],
  employment_years: [0, 50],
  credit_utilization: [0, 1],
  savings_months: [0, 120],
  on_time_ratio: [0, 1],
  missed_payments_12m: [0, 24],
};

export function parseFinance(raw: Record<string, unknown>): FinanceProfile {
  const out = {} as FinanceProfile;
  for (const [k, [lo, hi]] of Object.entries(FINANCE_RANGES) as [keyof FinanceProfile, [number, number]][]) {
    const v = Number(raw[k]);
    if (!Number.isFinite(v) || v < lo || v > hi)
      throw new HttpError(400, `${k.replace(/_/g, " ")} must be ${lo}–${hi}.`);
    out[k] = v;
  }
  if (out.existing_emi >= out.monthly_income)
    throw new HttpError(400, "Existing EMIs must be lower than monthly income.");
  return out;
}

export async function submitKyc(profile: Profile, form: FormData) {
  if (profile.role !== "borrower") throw new HttpError(403, "Only customers complete KYC.");
  if (profile.kyc_status === "verified") throw new HttpError(409, "Your KYC is already verified.");

  // Identity and finances come from the customer's DigiLocker (demo) record and its linked synthetic credit-bureau
  // profile (fetched and matched in step 1), never from what the browser sends now.
  const rec = await lockerRecord(profile.id);
  const fullName = rec.full_name;
  const phone = rec.phone;
  const city = rec.city;
  const idNumber = rec.doc_number;
  const finance: FinanceProfile = parseFinance(rec.finance as unknown as Record<string, unknown>);
  const pin = String(form.get("pin") ?? "");
  const method = form.get("method") === "digilocker" ? "digilocker" : "manual";
  if (!/^\d{4}$/.test(pin)) throw new HttpError(400, "Set a 4-digit payment PIN.");
  if (!DEMO_ID.test(idNumber) || REAL_LOOKING.some(r => r.test(idNumber)))
    throw new HttpError(400, "PAN (demo) must be DEMO followed by 8 digits.");

  const checks: LockerCheck[] = [
    { label: "PAN (demo) linked to you", ok: true, detail: `${idNumber} · claimed by this account only.` },
    { label: "Details fetched & locked", ok: true, detail: "Name, date of birth, city and bureau record are sealed." },
  ];
  let card: File;
  if (method === "digilocker") {
    // the card comes straight from the issuer after the customer allowed access on the DigiLocker (demo) page
    const fresh = rec.consented_at && Date.now() - new Date(rec.consented_at).getTime() < 30 * 60 * 1000;
    if (!fresh) throw new HttpError(409, "Allow access on the DigiLocker (demo) page first.");
    const issued = issuedCard(rec);
    card = new File([new Uint8Array(issued.bytes)], issued.name, { type: "application/pdf" });
    checks.push({ label: "DigiLocker consent", ok: true, detail: "You allowed TrustLend to read your PAN card." });
    checks.push({
      label: "Card received from issuer",
      ok: true,
      detail: "Sent directly by DigiLocker (demo), so it cannot be swapped.",
    });
  } else {
    const upload = form.get("document");
    if (!(upload instanceof File) || upload.size === 0) throw new HttpError(400, "Upload your PAN card PDF.");
    if (upload.size > 5 * 1024 * 1024) throw new HttpError(400, "Document must be under 5 MB.");
    const result = await compareWithLocker(profile.id, new Uint8Array(await upload.arrayBuffer()));
    checks.push(...result.checks);
    if (!result.ok) {
      await logCall({
        actor_id: profile.id,
        action: "kycDocumentMismatch",
        args: { failed: result.checks.filter(c => !c.ok).map(c => c.label) },
        status: "reverted",
      });
      return { status: "mismatch" as const, checks };
    }
    card = upload;
  }
  checks.push({
    label: "Credit-bureau record",
    ok: true,
    detail: "Income and repayment history locked from the bureau.",
  });

  let doc: KycRecord["doc"];
  {
    const buf = Buffer.from(await card.arrayBuffer());
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const pinned = await pinFile(card, { kind: "kyc-document", party: profile.id });
    doc = { cid: pinned.cid, sha256, name: card.name, size: pinned.size };
    checks.push({ label: "Stored on IPFS", ok: true, detail: `CID ${pinned.cid.slice(0, 18)}…` });
  }

  // One person, one account: the same demo PAN or mobile cannot verify a second account.
  const idHash = createHmac("sha256", secret()).update(`kyc-id:${idNumber}`).digest("base64url");
  const phoneHash = createHmac("sha256", secret()).update(`phone:${phone}`).digest("base64url");
  const { data: clash } = await db()
    .from("profiles")
    .select("id, kyc_id_hash, phone_hash")
    .or(`kyc_id_hash.eq.${idHash},phone_hash.eq.${phoneHash}`)
    .neq("id", profile.id)
    .limit(1);
  if (clash?.length)
    throw new HttpError(
      409,
      clash[0].kyc_id_hash === idHash
        ? "This ID is already linked to another TrustLend account."
        : "This mobile number is already linked to another TrustLend account.",
    );

  const kyc: KycRecord = {
    full_name: fullName,
    phone: `${phone.slice(0, 2)}******${phone.slice(-2)}`,
    city,
    id_type: "demo_id",
    id_number_masked: `DEMO****${idNumber.slice(-4)}`,
    id_number_hash: mac("kyc-id", profile.id, idNumber),
    method,
    doc,
    submitted_at: new Date().toISOString(),
  };
  const { error } = await db()
    .from("profiles")
    .update({
      full_name: fullName,
      phone: kyc.phone,
      city,
      kyc,
      finance,
      kyc_status: "pending",
      kyc_id_hash: idHash,
      phone_hash: phoneHash,
      pin_hash: mac("pin", profile.id, pin),
    })
    .eq("id", profile.id);
  if (error) throw error;
  await db()
    .from("documents")
    .insert({
      loan_id: null,
      owner_id: profile.id,
      kind: "kyc",
      name: doc!.name,
      cid: doc!.cid,
      sha256: doc!.sha256,
      size: doc!.size,
      mime: card.type || "application/pdf",
    });
  if (method === "digilocker") {
    const approved = await reviewKyc(
      null,
      profile.id,
      "approve",
      "Auto-verified: the uploaded PDF matches the DigiLocker (demo) issuer copy.",
    );
    return { ...approved, checks };
  }

  after(() => ensureParty(profile).catch(console.error));
  await pushNotice(profile.id, {
    kind: "kyc",
    title: "Verification submitted",
    body: "Your documents are pinned to IPFS and waiting for an admin to review them (usually within 2–3 days).",
    href: "/onboarding",
  });
  notifyUser(
    profile,
    "We received your verification",
    "Your details and sample PAN card are pinned to IPFS and waiting for an admin to review them — manual review usually takes up to 2–3 days. We'll email you as soon as it's done.",
  );
  await pushToRole("admin", {
    kind: "kyc",
    title: "New KYC to review",
    body: `${fullName} submitted identity documents.`,
    href: "/admin/kyc",
  });
  return { status: "pending" as const, checks };
}

export function checkPin(profile: Profile, pin: unknown) {
  if (!profile.pin_hash) throw new HttpError(400, "Set a payment PIN in your profile first.");
  const given = Buffer.from(mac("pin", profile.id, String(pin ?? "")));
  const expected = Buffer.from(profile.pin_hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new HttpError(401, "Incorrect PIN.");
}

/** Admin review. Approval sets the AI credit line and issues + anchors the identity credential. */
/** `admin` null = automatic approval (DigiLocker match). */
export async function reviewKyc(admin: Profile | null, userId: string, decision: "approve" | "reject", note: string) {
  const { data } = await db().from("profiles").select("*").eq("id", userId).single();
  const user = data as Profile | null;
  if (!user || user.kyc_status !== "pending") throw new HttpError(409, "This application is not awaiting review.");
  const reviewedAt = new Date().toISOString();
  const kyc = {
    ...user.kyc!,
    reviewed_at: reviewedAt,
    reviewer_id: admin?.id ?? "digilocker-demo",
    note: note.slice(0, 300),
  };

  if (decision === "reject") {
    await db().from("profiles").update({ kyc_status: "rejected", kyc }).eq("id", userId);
    await pushNotice(userId, {
      kind: "kyc",
      title: "Verification needs attention",
      body: `Reason: ${note || "Details could not be verified."} Please submit again.`,
      href: "/onboarding",
    });
    notifyUser(
      user,
      "Your TrustLend verification needs attention",
      `Reason: ${escape(note || "Details could not be verified.")}`,
    );
    return { status: "rejected" as const };
  }

  const history = await creditHistory(userId);
  const line = creditLine(applicantFor(user, history));
  // Everyone starts on the first step of the admin's limit ladder; repaying on time moves them up.
  const { ladder } = await getPolicy();
  const startLimit = limitFor(0, ladder);
  const verified: Profile = {
    ...user,
    kyc_status: "verified",
    kyc,
    credit_limit: startLimit,
    credit_score: line.score,
    limit_tier: 0,
  };
  await db()
    .from("profiles")
    .update({ kyc_status: "verified", kyc, credit_limit: startLimit, credit_score: line.score, limit_tier: 0 })
    .eq("id", userId);
  await logCall({
    actor_id: admin?.id ?? userId,
    action: admin ? "kycApproved" : "kycAutoVerifiedDigilocker",
    args: { user: userId, limit: startLimit },
    status: "success",
  });

  after(async () => {
    try {
      await ensureParty(verified);
      const credential = await issueCredential(verified);
      await anchorCredential(verified, credential);
    } catch (e) {
      console.error(e);
    }
  });
  await pushNotice(userId, {
    kind: "kyc",
    title: "You're verified · credit line ready",
    body: `Your first credit limit is ₹${startLimit.toLocaleString("en-IN")}. Repay on time and it grows with every loan.`,
    href: "/borrow",
  });
  notifyUser(
    user,
    "You're verified — your credit line is ready",
    `Your identity is verified. Your first credit limit is <b>₹${startLimit.toLocaleString("en-IN")}</b>. Repay on time and it grows with every loan.`,
    { label: "Borrow now", href: "/borrow" },
  );
  return { status: "verified" as const, credit_limit: startLimit, credit_score: line.score };
}

function notifyUser(user: Profile, subject: string, body: string, cta?: { label: string; href: string }) {
  after(() => mailUser(user.id, subject, body, cta));
}

const escape = (s: string) =>
  s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
