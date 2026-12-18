// Credit-risk inference for the model trained in ml/train.py. Pure functions, so the apply form can
// show a live preview and the server can compute the authoritative result with the same code.
import MODEL from "./model/credit_model.json";
import type { Applicant, FactorContribution, RiskCategory } from "@/types/app";

export { MODEL };

const ANNUAL_RATE_FOR_EMI = 0.12; // must match emi() in ml/train.py

export function emi(principal: number, tenureMonths: number, annualRate = ANNUAL_RATE_FOR_EMI) {
  const r = annualRate / 12;
  if (r === 0) return principal / tenureMonths;
  return (principal * r * (1 + r) ** tenureMonths) / ((1 + r) ** tenureMonths - 1);
}

/** The exact feature vector the model was trained on. */
export function features(a: Applicant, amount: number, tenureMonths: number): Record<string, number> {
  return {
    debt_to_income: (a.existing_emi + emi(amount, tenureMonths)) / a.monthly_income,
    loan_to_income: amount / (a.monthly_income * 12),
    on_time_ratio: a.on_time_ratio,
    missed_payments_12m: a.missed_payments_12m,
    employment_years: a.employment_years,
    credit_utilization: a.credit_utilization,
    savings_months: a.savings_months,
    tenure_months: tenureMonths,
    log_income: Math.log(a.monthly_income),
  };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
function display(key: string, v: number, a: Applicant) {
  switch (key) {
    case "debt_to_income":
    case "on_time_ratio":
    case "credit_utilization":
      return pct(v);
    case "loan_to_income":
      return `${v.toFixed(2)}× annual income`;
    case "missed_payments_12m":
      return `${v}`;
    case "employment_years":
      return `${v} yrs`;
    case "savings_months":
      return `${v} months`;
    case "tenure_months":
      return `${v} months`;
    case "log_income":
      return `₹${a.monthly_income.toLocaleString("en-IN")}/month`;
    default:
      return String(v);
  }
}

export function categoryFor(pd: number): RiskCategory {
  if (pd < MODEL.thresholds.low_max) return "Low";
  if (pd < MODEL.thresholds.medium_max) return "Medium";
  return "High";
}

/** Policy, not ML: the rate a lender is offered as a starting point for each category. */
export function suggestedRateBps(category: RiskCategory, baseRateBps: number) {
  return baseRateBps + (category === "Low" ? 0 : category === "Medium" ? 300 : 650);
}

export function predict(a: Applicant, amount: number, tenureMonths: number) {
  const x = features(a, amount, tenureMonths);
  let logit = MODEL.intercept;
  const factors: FactorContribution[] = MODEL.features.map(f => {
    const value = x[f.key];
    const contribution = f.weight * ((value - f.mean) / f.std);
    logit += contribution;
    return {
      key: f.key,
      label: f.label,
      value: Math.round(value * 10_000) / 10_000,
      display: display(f.key, Math.round(value * 100) / 100, a),
      contribution: Math.round(contribution * 1000) / 1000,
    };
  });
  const pd = 1 / (1 + Math.exp(-logit));
  return {
    pd: Math.round(pd * 10_000) / 10_000,
    score: Math.round(900 - 600 * pd),
    category: categoryFor(pd),
    factors: factors.sort((p, q) => Math.abs(q.contribution) - Math.abs(p.contribution)),
  };
}

/** Plain-language explanation built only from the model's own contributions (used when no LLM key). */
export function templateExplanation(category: RiskCategory, pd: number, factors: FactorContribution[]) {
  const up = factors.filter(f => f.contribution > 0.05).slice(0, 2);
  const down = factors.filter(f => f.contribution < -0.05).slice(0, 2);
  const list = (fs: FactorContribution[]) => fs.map(f => `${f.label.toLowerCase()} (${f.display})`).join(" and ");
  const chance = pd < 0.01 ? "under 1%" : `${Math.round(pd * 100)}%`;
  const parts = [`${category} risk: an estimated ${chance} chance of default.`];
  if (up.length) parts.push(`Compared with a typical applicant, risk is pushed up mainly by ${list(up)}.`);
  if (down.length) parts.push(`${up.length ? "It is" : "Risk is"} reduced by ${list(down)}.`);
  return parts.join(" ");
}

export const SAMPLE_APPLICANTS: Record<
  "strong" | "average" | "risky",
  { amount: number; tenure: number; a: Applicant }
> = {
  strong: {
    amount: 120_000,
    tenure: 24,
    a: {
      monthly_income: 85_000,
      existing_emi: 6_000,
      on_time_ratio: 0.98,
      missed_payments_12m: 0,
      employment_years: 7,
      credit_utilization: 0.18,
      savings_months: 8,
    },
  },
  average: {
    amount: 150_000,
    tenure: 24,
    a: {
      monthly_income: 32_000,
      existing_emi: 6_000,
      on_time_ratio: 0.84,
      missed_payments_12m: 1,
      employment_years: 2,
      credit_utilization: 0.55,
      savings_months: 1.5,
    },
  },
  risky: {
    amount: 40_000,
    tenure: 12,
    a: {
      monthly_income: 16_000,
      existing_emi: 6_500,
      on_time_ratio: 0.62,
      missed_payments_12m: 4,
      employment_years: 0.5,
      credit_utilization: 0.82,
      savings_months: 0.3,
    },
  },
};
