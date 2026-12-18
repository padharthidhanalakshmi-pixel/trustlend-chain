import { SITE_URL, emailLayout, sendEmail } from "./email";
import { HttpError } from "./http";
import { createAdminClient } from "./supabaseAdmin";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import "server-only";

/**
 * DigiLocker (demo): a simulated document issuer.
 *
 * At signup it issues each user a synthetic ID document as a PDF, seals it (HMAC over the PDF's SHA-256 and its
 * fields, standing in for the issuer's digital signature), keeps its own copy, and emails the PDF to the user.
 * KYC "via DigiLocker" then compares the PDF the user uploads with the issuer's copy: identical bytes and a valid
 * seal → genuine; anything else → rejected. Real DigiLocker works the same way with a government signature;
 * the hackathon rules forbid real Aadhaar/PAN, so every document here is synthetic and labelled as a sample.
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
};

export type LockerCheck = { label: string; ok: boolean; detail: string };

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const sealOf = (r: Pick<LockerRow, "doc_number" | "full_name" | "dob" | "sha256">) =>
  createHmac("sha256", sealKey()).update(`${r.doc_number}|${r.full_name}|${r.dob}|${r.sha256}`).digest("hex");
const sameHex = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
const normName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const fmtDob = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

const WARM = rgb(0.95, 0.65, 0.35);
const INK = rgb(0.07, 0.05, 0.04);
const MUTED = rgb(0.45, 0.4, 0.36);

async function buildPdf(r: { doc_number: string; full_name: string; dob: string; issued_at: string; seal?: string }) {
  const pdf = await PDFDocument.create();
  const fixed = new Date(r.issued_at);
  // fixed metadata so the same record always renders to the same bytes
  pdf.setCreationDate(fixed);
  pdf.setModificationDate(fixed);
  pdf.setTitle(`Sample ID ${r.doc_number}`);
  pdf.setSubject("DigiLocker (demo) sample identity document — not a government document");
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
  row("Demo ID number", r.doc_number.replace(/^(DEMO)(\d{4})(\d{4})$/, "$1 $2 $3"), mono);
  page.drawText("DATE OF BIRTH", { x: 230, y: 170, size: 7, font: bold, color: MUTED });
  page.drawText(fmtDob(r.dob), { x: 230, y: 155, size: 12, font, color: INK });
  page.drawText("ISSUED", { x: 230, y: 132, size: 7, font: bold, color: MUTED });
  page.drawText(fmtDob(r.issued_at.slice(0, 10)), { x: 230, y: 117, size: 12, font, color: INK });

  page.drawLine({ start: { x: 22, y: 82 }, end: { x: 398, y: 82 }, thickness: 0.5, color: MUTED });
  page.drawText("Upload this exact file on TrustLend > Verify identity > DigiLocker (demo).", {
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
  return pdf.save();
}

async function newDocNumber() {
  for (let i = 0; i < 6; i++) {
    const n = `DEMO${randomInt(10_000_000, 100_000_000)}`;
    const { data } = await db().from("locker_ids").select("user_id").eq("doc_number", n).maybeSingle();
    if (!data) return n;
  }
  throw new Error("Could not allocate a demo ID number");
}

async function getRow(userId: string) {
  const { data } = await db().from("locker_ids").select("*").eq("user_id", userId).maybeSingle();
  return data as LockerRow | null;
}

/** Issues (once) the user's sample ID and keeps the issuer copy. Returns the stored record. */
export async function issueLockerId(userId: string, fullName?: string) {
  const existing = await getRow(userId);
  if (existing) return existing;
  let name = (fullName ?? "").trim();
  if (!name) {
    const { data } = await db().from("profiles").select("full_name, email").eq("id", userId).single();
    name = (data?.full_name as string) || String(data?.email ?? "Demo User").split("@")[0];
  }
  name = name.slice(0, 40);
  const year = 1975 + randomInt(0, 29);
  const dob = `${year}-${String(randomInt(1, 13)).padStart(2, "0")}-${String(randomInt(1, 29)).padStart(2, "0")}`;
  const doc_number = await newDocNumber();
  const issued_at = new Date().toISOString();
  const bytes = await buildPdf({ doc_number, full_name: name, dob, issued_at });
  const row = { user_id: userId, doc_number, full_name: name, dob, issued_at, sha256: sha(bytes) } as LockerRow;
  row.seal = sealOf(row);
  row.pdf = Buffer.from(bytes).toString("base64");
  const { error } = await db().from("locker_ids").insert(row);
  if (error) {
    const again = await getRow(userId); // a parallel request won the race
    if (again) return again;
    throw error;
  }
  return row;
}

const fileName = (r: LockerRow) => `TrustLend-DigiLocker-demo-${r.doc_number}.pdf`;

/** Emails the sample ID PDF. Returns false for demo/test addresses (they cannot receive mail). */
export async function emailLockerId(userId: string, fullName?: string) {
  const row = await issueLockerId(userId, fullName);
  const { data } = await db().from("profiles").select("email").eq("id", userId).single();
  const to = data?.email as string | undefined;
  if (!to || /\.(test|demo)$/.test(to)) return { sent: false, row };
  const body = `Your sample identity document from <b>DigiLocker (demo)</b> is attached.<br><br>
    <b>Demo ID:</b> ${row.doc_number}<br><br>
    To get verified in a few minutes, open <b>Verify identity</b>, choose <b>DigiLocker (demo)</b> and upload this exact PDF.
    We compare it with the issuer's copy: if even one character was changed, it won't match.<br><br>
    <span style="color:#a08c78;font-size:13px">This is synthetic test data for a hackathon prototype — not a government document.</span>`;
  await sendEmail({
    to,
    subject: "Your DigiLocker (demo) ID document",
    html: emailLayout("Your sample ID document", body, { label: "Verify identity", href: "/onboarding" }),
    attachments: [{ filename: fileName(row), content: Buffer.from(row.pdf, "base64"), contentType: "application/pdf" }],
  });
  await db().from("locker_ids").update({ emailed_at: new Date().toISOString() }).eq("user_id", userId);
  return { sent: true, row };
}

export async function lockerStatus(userId: string) {
  const row = await getRow(userId);
  return row
    ? {
        issued: true as const,
        doc_number: row.doc_number,
        full_name: row.full_name,
        issued_at: row.issued_at,
        emailed_at: row.emailed_at,
      }
    : { issued: false as const };
}

/** The user's own PDF; `tampered` gives a copy with an edited name, to demonstrate a rejection. */
export async function lockerPdf(userId: string, tampered = false) {
  const row = await issueLockerId(userId);
  if (!tampered) return { name: fileName(row), bytes: Buffer.from(row.pdf, "base64") };
  const bytes = await buildPdf({ ...row, full_name: `${row.full_name.split(" ")[0]} Kumar Edited` });
  return { name: fileName(row).replace(".pdf", "-EDITED.pdf"), bytes: Buffer.from(bytes) };
}

/** Compares an uploaded PDF with the issuer's copy. Every check must pass. */
export async function compareWithLocker(userId: string, upload: Uint8Array, formName: string) {
  const row = await getRow(userId);
  if (!row) throw new HttpError(400, "No DigiLocker (demo) document has been issued to you yet. Use “Email me my ID”.");
  const uploaded = sha(upload);
  const checks: LockerCheck[] = [
    {
      label: "Issuer seal",
      ok: sameHex(row.seal, sealOf(row)),
      detail: "The issuer's record carries a valid seal (it has not been altered in our database).",
    },
    {
      label: "Document matches DigiLocker copy",
      ok: sameHex(uploaded, row.sha256),
      detail: sameHex(uploaded, row.sha256)
        ? `SHA-256 ${uploaded.slice(0, 16)}… is identical to the issuer's copy.`
        : `Uploaded file SHA-256 ${uploaded.slice(0, 16)}… differs from the issuer's ${row.sha256.slice(0, 16)}… — edited or someone else's document.`,
    },
    {
      label: "Name matches",
      ok: normName(formName) === normName(row.full_name),
      detail: `DigiLocker has “${row.full_name}”; the form says “${formName.trim()}”.`,
    },
  ];
  return { ok: checks.every(c => c.ok), checks, row };
}
