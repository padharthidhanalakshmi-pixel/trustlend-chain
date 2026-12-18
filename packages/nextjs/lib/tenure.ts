// Repayment periods offered to customers, shared by the borrow screen and the server.
// Short loans (7 / 15 days) are one bullet repayment; monthly loans repay in equal EMIs.

export type TenureOption = { code: string; label: string; days?: number; months?: number };

export const TENURES: TenureOption[] = [
  { code: "7d", label: "1 week", days: 7 },
  { code: "15d", label: "15 days", days: 15 },
  { code: "1m", label: "1 month", months: 1 },
  { code: "2m", label: "2 months", months: 2 },
  { code: "3m", label: "3 months", months: 3 },
  { code: "6m", label: "6 months", months: 6 },
  { code: "9m", label: "9 months", months: 9 },
  { code: "12m", label: "12 months", months: 12 },
];

export const tenureByCode = (code: string) => TENURES.find(t => t.code === code);

/** Human label for a stored loan. */
export function tenureLabel(loan: { tenure_months: number; tenure_days?: number | null }) {
  if (loan.tenure_days) return loan.tenure_days === 7 ? "1 week" : `${loan.tenure_days} days`;
  return loan.tenure_months === 1 ? "1 month" : `${loan.tenure_months} months`;
}

/**
 * The contract charges simple interest per month: total = p + p·rate·months / 120000.
 * A days-loan is recorded on-chain as 1 period with the annual rate pro-rated to the days,
 * so the database and the contract always agree on the amount due.
 */
export function chainTerms(annualRateBps: number, t: { tenure_months: number; tenure_days?: number | null }) {
  if (t.tenure_days) return { months: 1, rateBps: Math.max(1, Math.round((annualRateBps * t.tenure_days * 12) / 365)) };
  return { months: t.tenure_months, rateBps: annualRateBps };
}

export function totalDue(
  principal: number,
  annualRateBps: number,
  t: { tenure_months: number; tenure_days?: number | null },
) {
  const { months, rateBps } = chainTerms(annualRateBps, t);
  return principal + Math.floor((principal * rateBps * months) / 120_000);
}

/** Number of instalments: a days-loan is one repayment. */
export const instalments = (t: { tenure_months: number; tenure_days?: number | null }) =>
  t.tenure_days ? 1 : t.tenure_months;
