import { instalments, tenureLabel } from "@/lib/tenure";
import type { Loan } from "@/types/app";
import { createHash } from "node:crypto";
import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, rgb } from "pdf-lib";
import "server-only";

const INDIGO = rgb(0.31, 0.36, 0.84);
const INK = rgb(0.09, 0.08, 0.18);
const MUTED = rgb(0.43, 0.42, 0.53);
const inr = (n: number) => `INR ${Math.round(n).toLocaleString("en-IN")}`;

type Parties = { borrowerName: string; borrowerParty: string; lenderName: string; lenderParty: string };

/** Builds the simulated loan agreement PDF (synthetic parties and amounts only). */
export async function buildAgreementPdf(loan: Loan, parties: Parties, ledgerHash: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`TrustLend loan agreement ${loan.ref}`);
  pdf.setSubject("Simulated loan agreement — demo only");
  const page = pdf.addPage([595, 842]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  page.drawRectangle({ x: 0, y: 762, width: 595, height: 80, color: INDIGO });
  page.drawText("TrustLend", { x: 48, y: 806, size: 22, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Simulated Loan Agreement", { x: 48, y: 784, size: 12, font, color: rgb(0.9, 0.92, 1) });
  page.drawText(loan.ref, { x: 470, y: 806, size: 14, font: bold, color: rgb(1, 1, 1) });

  let y = 730;
  const line = (label: string, value: string, f: PDFFont = font) => {
    page.drawText(label, { x: 48, y, size: 10, font, color: MUTED });
    page.drawText(value, { x: 210, y, size: 10, font: f, color: INK });
    y -= 18;
  };
  const heading = (t: string) => {
    y -= 8;
    page.drawText(t, { x: 48, y, size: 12, font: bold, color: INDIGO });
    y -= 20;
  };

  const rate = (loan.rate_bps ?? 0) / 100;
  const monthly = (loan.total_due ?? loan.amount) / instalments(loan); // equal instalments of the simple-interest total
  heading("Parties");
  line("Borrower", parties.borrowerName, bold);
  line("Borrower party id", shortHex(parties.borrowerParty), mono);
  line("Lender", parties.lenderName, bold);
  line("Lender party id", shortHex(parties.lenderParty), mono);

  heading("Terms");
  line("Principal", inr(loan.amount), bold);
  line("Interest rate", `${rate.toFixed(2)}% p.a. (simple, recorded on-chain)`);
  line("Tenure", tenureLabel(loan));
  line("Total repayable", inr(loan.total_due ?? loan.amount), bold);
  line("Indicative EMI", inr(monthly));
  line("Purpose", loan.purpose || "—");
  line("AI risk assessment", `${loan.risk?.category ?? "—"} risk · score ${loan.risk?.score ?? "—"}`);
  line("Model version", loan.risk?.model_version ?? "—", mono);

  heading("Conditions (enforced by the LoanManager smart contract)");
  for (const c of [
    "1. Funds are disbursed only after approval and after this agreement is stored on IPFS.",
    "2. Only the approving lender can disburse; the lender must hold sufficient demo credits.",
    "3. A repayment may not exceed the outstanding amount; the loan closes when fully repaid.",
    "4. Every lifecycle event is hash-linked and anchored on the Ethereum Sepolia test network.",
  ]) {
    page.drawText(c, { x: 48, y, size: 9.5, font, color: INK });
    y -= 15;
  }

  heading("Integrity");
  line("Ledger hash at approval", shortHex(ledgerHash, 18), mono);
  line("Generated", new Date().toUTCString());

  drawDisclaimer(page, font);
  const bytes = await pdf.save();
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
}

const shortHex = (h: string, n = 10) => (h.length > 2 * n + 2 ? `${h.slice(0, n + 2)}...${h.slice(-n)}` : h);

function drawDisclaimer(page: PDFPage, font: PDFFont) {
  page.drawRectangle({ x: 48, y: 48, width: 499, height: 46, color: rgb(0.96, 0.96, 1) });
  page.drawText("DEMONSTRATION ONLY — not a real credit agreement. All names, amounts and", {
    x: 58,
    y: 76,
    size: 8.5,
    font,
    color: MUTED,
  });
  page.drawText("repayments are synthetic test data. No real money or identity documents are involved.", {
    x: 58,
    y: 62,
    size: 8.5,
    font,
    color: MUTED,
  });
}
