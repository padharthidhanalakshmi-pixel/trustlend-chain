import bureau from "./bureau.json";
import { SITE_URL, emailLayout, sendEmail } from "./email";
import { HttpError } from "./http";
import { createAdminClient } from "./supabaseAdmin";
import type { FinanceProfile } from "@/types/app";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import "server-only";

/**
 * DigiLocker (demo) + synthetic credit bureau.
 *
 * KYC step 1: the customer types a demo PAN (DEMO + 8 digits) with their name, date of birth and city and taps
 * "Fetch details". The ID's digits pick one row of the model's own synthetic dataset (digits mod 400 →
 * server/bureau.json, sampled from ml/data/synthetic_loans.csv): that row is their income and credit history,
 * locked from then on. The ID is now claimed by this customer and nobody else can use it.
 * The issuer then creates a sealed ID-card PDF from those details, keeps its own copy and emails it.
 * KYC step 2 proves the card: DigiLocker consent (the issuer sends its copy) or a manual upload that must be
 * byte-identical to the issued card. Synthetic data only; the real DigiLocker / bureau are not used.
 */

const db = () => createAdminClient();
const sealKey = () => {
  const s = process.env.OTP_SECRET;
  if (!s) throw new Error("OTP_SECRET is not set");
  return createHmac("sha256", s).update("demo-locker-issuer").digest();
};

type LockerRow = {
  user_id: string;
  doc_number: string;
  full_name: string;
  dob: string;
  sha256: string;
  seal: string;
  pdf: string;
  issued_at: string;
  emailed_at: string | null;
  phone: string;
  city: string;
  finance: FinanceProfile;
  fetched_at: string | null;
  consented_at: string | null;
};

export type LockerCheck = { label: string; ok: boolean; detail: string };

/** The bureau row for a demo PAN: its 8 digits mod the number of rows. Same ID → same record, always. */
function bureauRow(docNumber: string) {
  return Number(docNumber.slice(4)) % bureau.rows.length;
}
function bureauFor(docNumber: string): FinanceProfile {
  const [monthly_income, existing_emi, employment_years, credit_utilization, savings_months, on_time_ratio, missed] =
    bureau.rows[bureauRow(docNumber)];
  return {
    monthly_income,
    existing_emi,
    employment_years,
    credit_utilization,
    savings_months,
    on_time_ratio,
    missed_payments_12m: missed,
  };
}
/** A sample mobile number derived from the ID (synthetic, never a real one). */
const phoneFor = (docNumber: string) =>
  `9${(createHash("sha256").update(`phone:${docNumber}`).digest().readUInt32BE(0) % 1_000_000_000)
    .toString()
    .padStart(9, "0")}`;

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const sealOf = (r: Pick<LockerRow, "doc_number" | "full_name" | "dob" | "sha256" | "phone" | "city" | "finance">) =>
  createHmac("sha256", sealKey())
    .update(
      `${r.doc_number}|${r.full_name}|${r.dob}|${r.sha256}|${r.phone}|${r.city}|${JSON.stringify(r.finance, Object.keys(r.finance).sort())}`,
    )
    .digest("hex");
const sameHex = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const clean = (s: unknown) =>
  String(s ?? "")
    .trim()
    .replace(/\s+/g, " ");
const fmtDob = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const WARM = rgb(0.95, 0.65, 0.35);
const INK = rgb(0.07, 0.05, 0.04);
const MUTED = rgb(0.45, 0.4, 0.36);

async function buildPdf(r: { doc_number: string; full_name: string; dob: string; issued_at: string; city: string }) {
  const pdf = await PDFDocument.create();
  const fixed = new Date(r.issued_at);
  // fixed metadata so the same record always renders to the same bytes
  pdf.setCreationDate(fixed);
  pdf.setModificationDate(fixed);
  pdf.setTitle(`Sample PAN ${r.doc_number}`);
  pdf.setSubject("DigiLocker (demo) sample PAN card — not a government document");
  pdf.setProducer("TrustLend demo issuer");
  pdf.setCreator("TrustLend");
  const page = pdf.addPage([420, 270]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  page.drawRectangle({ x: 0, y: 0, width: 420, height: 270, color: rgb(1, 0.98, 0.95) });
  page.drawRectangle({ x: 0, y: 214, width: 420, height: 56, color: INK });
  page.drawText("DigiLocker (demo)", { x: 22, y: 245, size: 15, font: bold, color: rgb(1, 0.83, 0.6) });
  page.drawText("Simulated issuer for the TrustLend hackathon prototype", {
    x: 22,
    y: 228,
    size: 8,
    font,
    color: rgb(0.85, 0.8, 0.75),
  });
  page.drawRectangle({ x: 0, y: 196, width: 420, height: 18, color: WARM });
  page.drawText("SAMPLE  ·  NOT A GOVERNMENT DOCUMENT  ·  SYNTHETIC DATA", {
    x: 22,
    y: 201,
    size: 8,
    font: bold,
    color: INK,
  });

  let y = 170;
  const row = (label: string, value: string, f = font, size = 12) => {
    page.drawText(label.toUpperCase(), { x: 22, y, size: 7, font: bold, color: MUTED });
    page.drawText(value, { x: 22, y: y - 15, size, font: f, color: INK });
    y -= 38;
  };
  row("Name", r.full_name, bold, 13);
  row("PAN number (demo)", r.doc_number.replace(/^(DEMO)(\d{4})(\d{4})$/, "$1 $2 $3"), mono);
  page.drawText("DATE OF BIRTH", { x: 230, y: 170, size: 7, font: bold, color: MUTED });
  page.drawText(fmtDob(r.dob), { x: 230, y: 155, size: 12, font, color: INK });
  page.drawText("CITY", { x: 230, y: 132, size: 7, font: bold, color: MUTED });
  page.drawText(r.city, { x: 230, y: 117, size: 12, font, color: INK });

  page.drawLine({ start: { x: 22, y: 82 }, end: { x: 398, y: 82 }, thickness: 0.5, color: MUTED });
  page.drawText("Issued after your details were fetched on TrustLend > Verify identity.", {
    x: 22,
    y: 66,
    size: 8,
    font,
    color: MUTED,
  });
  page.drawText("Any edit changes its fingerprint and the issuer's copy will no longer match.", {
    x: 22,
    y: 54,
    size: 8,
    font,
    color: MUTED,
  });
  page.drawText(SITE_URL.replace(/^https?:\/\//, ""), { x: 22, y: 30, size: 8, font: bold, color: WARM });
  page.drawText(`Issued ${fmtDob(r.issued_at.slice(0, 10))}`, { x: 300, y: 30, size: 8, font, color: MUTED });
  return pdf.save();
}

async function getRow(userId: string) {
  const { data } = await db().from("locker_ids").select("*").eq("user_id", userId).maybeSingle();
  return data as LockerRow | null;
}
async function requireRow(userId: string) {
  const row = await getRow(userId);
  if (!row) throw new HttpError(409, "Fetch your details first (demo PAN, name, date of birth and city).");
  return row;
}

const fileName = (r: LockerRow) => `TrustLend-DigiLocker-demo-${r.doc_number}.pdf`;
const publicRecord = (row: LockerRow) => ({
  doc_number: row.doc_number,
  full_name: row.full_name,
  dob: row.dob,
  city: row.city,
  phone: row.phone,
  finance: row.finance,
  bureau_row: bureauRow(row.doc_number),
});

export async function lockerStatus(userId: string) {
  const row = await getRow(userId);
  return {
    fetched: !!row,
    consented: !!row?.consented_at,
    emailed_at: row?.emailed_at ?? null,
    record: row ? publicRecord(row) : null,
  };
}

const REAL_ID = [/^\d{12}$/, /^[A-Z]{5}\d{4}[A-Z]$/];

/**
 * "Fetch details". Claims the demo PAN for this customer, locks the bureau record its digits point to, issues the
 * sealed PAN card and (in the background) emails it. Fetching again returns the same locked record.
 */
export async function fetchDetails(
  userId: string,
  input: { doc_number?: unknown; full_name?: unknown; dob?: unknown; city?: unknown },
) {
  const id = clean(input.doc_number).toUpperCase().replace(/\s/g, "");
  if (REAL_ID.some(r => r.test(id)))
    throw new HttpError(400, "That looks like a real Aadhaar/PAN. Use a demo PAN: DEMO followed by 8 digits.");
  if (!/^DEMO\d{8}$/.test(id))
    throw new HttpError(400, "PAN (demo) must be DEMO followed by 8 digits, e.g. DEMO12345678.");

  const existing = await getRow(userId);
  if (existing) {
    if (existing.doc_number !== id)
      throw new HttpError(409, `Your details are already fetched with ${existing.doc_number}. It can't be changed.`);
    return { ok: true as const, checks: fetchChecks(existing, true), record: publicRecord(existing), emailed: false };
  }

  const name = clean(input.full_name);
  const dob = clean(input.dob).slice(0, 10);
  const city = clean(input.city);
  if (name.length < 3 || name.length > 40 || !/^[A-Za-z][A-Za-z .'-]+$/.test(name))
    throw new HttpError(400, "Enter your full name (letters only).");
  const birth = new Date(`${dob}T00:00:00Z`);
  const age = (Date.now() - birth.getTime()) / (365.25 * 86400000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(age) || age < 18 || age > 80)
    throw new HttpError(400, "Enter a date of birth for an adult (18–80 years).");
  if (city.length < 2 || city.length > 40 || !/^[A-Za-z][A-Za-z .-]+$/.test(city))
    throw new HttpError(400, "Enter your city.");

  const { data: taken } = await db().from("locker_ids").select("user_id").eq("doc_number", id).maybeSingle();
  if (taken) throw new HttpError(409, `${id} is already used by another account. Each demo PAN works for one person.`);

  const issued_at = new Date().toISOString();
  const bytes = await buildPdf({ doc_number: id, full_name: name, dob, issued_at, city });
  const row = {
    user_id: userId,
    doc_number: id,
    full_name: name,
    dob,
    city,
    phone: phoneFor(id),
    finance: bureauFor(id),
    issued_at,
    fetched_at: issued_at,
    consented_at: null,
    emailed_at: null,
    sha256: sha(bytes),
    pdf: Buffer.from(bytes).toString("base64"),
  } as LockerRow;
  row.seal = sealOf(row);
  const { error } = await db().from("locker_ids").insert(row);
  if (error) {
    if (error.code === "23505")
      throw new HttpError(409, `${id} was just claimed by another account. Choose a different demo PAN.`);
    throw error;
  }
  return { ok: true as const, checks: fetchChecks(row, false), record: publicRecord(row), emailed: true };
}

function fetchChecks(row: LockerRow, again: boolean): LockerCheck[] {
  return [
    { label: "ID format", ok: true, detail: "DEMO + 8 digits — synthetic, not a real Aadhaar/PAN." },
    {
      label: again ? "ID linked to you" : "ID available",
      ok: true,
      detail: again
        ? `${row.doc_number} is already linked to your account.`
        : `${row.doc_number} is now linked to you only.`,
    },
    {
      label: "Credit-bureau record found",
      ok: true,
      detail: `Digits ${row.doc_number.slice(4)} → record #${bureauRow(row.doc_number)} of the synthetic bureau (from the model's 6,000-row dataset).`,
    },
    {
      label: "Details locked",
      ok: true,
      detail: "Name, date of birth, city, income and credit history can't be changed now.",
    },
    { label: "PAN card issued", ok: true, detail: "DigiLocker (demo) sealed your card and is emailing it to you." },
  ];
}

/** Emails the sealed PAN card. Returns false for demo/test addresses (they cannot receive mail). */
export async function emailLockerId(userId: string) {
  const row = await requireRow(userId);
  const { data } = await db().from("profiles").select("email").eq("id", userId).single();
  const to = data?.email as string | undefined;
  if (!to || /\.(test|demo)$/.test(to)) return { sent: false };
  const body = `Your details were fetched and DigiLocker (demo) issued your sample PAN card. It is attached.<br><br>
    <b>PAN (demo):</b> ${row.doc_number}<br><b>Name:</b> ${row.full_name}<br><b>City:</b> ${row.city}<br><br>
    Next, on <b>Verify identity</b>: choose <b>DigiLocker (demo)</b> and tap <b>Allow</b> (verified in minutes),
    or upload this exact PDF for manual review (up to 2–3 days). An edited PDF is rejected.<br><br>
    <span style="color:#a08c78;font-size:13px">Synthetic test data for a hackathon prototype — not a government document.</span>`;
  await sendEmail({
    to,
    subject: `Your DigiLocker (demo) PAN card · ${row.doc_number}`,
    html: emailLayout("Your sample PAN card", body, { label: "Continue verification", href: "/onboarding" }),
    attachments: [{ filename: fileName(row), content: Buffer.from(row.pdf, "base64"), contentType: "application/pdf" }],
  });
  await db().from("locker_ids").update({ emailed_at: new Date().toISOString() }).eq("user_id", userId);
  return { sent: true };
}

/** The customer's own card; `tampered` gives a copy with an edited name, to demonstrate a rejection. */
export async function lockerPdf(userId: string, tampered = false) {
  const row = await requireRow(userId);
  if (!tampered) return { name: fileName(row), bytes: Buffer.from(row.pdf, "base64") };
  const bytes = await buildPdf({ ...row, full_name: `${row.full_name.split(" ")[0]} Kumar Edited` });
  return { name: fileName(row).replace(".pdf", "-EDITED.pdf"), bytes: Buffer.from(bytes) };
}

/** The DigiLocker (demo) consent screen. */
export async function setConsent(userId: string, allow: boolean) {
  await requireRow(userId);
  await db()
    .from("locker_ids")
    .update({ consented_at: allow ? new Date().toISOString() : null })
    .eq("user_id", userId);
  return { consented: allow };
}

export async function consentSummary(userId: string) {
  const row = await getRow(userId);
  return row
    ? { fetched: true, name: row.full_name, doc_number: row.doc_number.replace(/^(DEMO)\d{4}(\d{4})$/, "$1****$2") }
    : { fetched: false, name: "", doc_number: "" };
}

/** Trusted values for KYC submit: the fetched record, with a valid seal. */
export async function lockerRecord(userId: string) {
  const row = await requireRow(userId);
  if (!sameHex(row.seal, sealOf(row))) throw new HttpError(409, "Your DigiLocker (demo) record failed its seal check.");
  return row;
}

/** Manual path: an uploaded card must be byte-identical to the issued one. */
export async function compareWithLocker(userId: string, upload: Uint8Array) {
  const row = await requireRow(userId);
  const uploaded = sha(upload);
  const same = sameHex(uploaded, row.sha256);
  const checks: LockerCheck[] = [
    {
      label: "Document matches the issued card",
      ok: same,
      detail: same
        ? `SHA-256 ${uploaded.slice(0, 16)}… is identical to the DigiLocker (demo) copy.`
        : `SHA-256 ${uploaded.slice(0, 16)}… differs from the issued card ${row.sha256.slice(0, 16)}… — edited, or a different file.`,
    },
    {
      label: "Issuer seal",
      ok: sameHex(row.seal, sealOf(row)),
      detail: "The DigiLocker (demo) record has not been altered.",
    },
  ];
  return { ok: checks.every(c => c.ok), checks, row };
}

/** The issuer's own copy of the card, shared when the customer allows DigiLocker access. */
export function issuedCard(row: LockerRow) {
  return { name: fileName(row), bytes: Buffer.from(row.pdf, "base64") };
}
