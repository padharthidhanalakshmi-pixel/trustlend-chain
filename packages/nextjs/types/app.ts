// Shared types used by both frontend and backend.

export type Role = "borrower" | "lender" | "admin" | "auditor";

export type ExplanationSource = "groq" | "gemini" | "template";

export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: Role;
  wallet_address: string | null;
  party_id: string | null;
  credential: IdentityCredential | null;
  credential_tx: string | null;
  onchain_registered: boolean;
  phone: string | null;
  city: string | null;
  kyc_status: KycStatus;
  kyc: KycRecord | null;
  finance: FinanceProfile | null;
  credit_limit: number | null;
  credit_score: number | null;
  pin_hash: string | null;
  limit_tier: number;
  blocked?: boolean;
  blocked_reason?: string | null;
  blocked_at?: string | null;
  created_at: string;
};

export type KycStatus = "none" | "pending" | "verified" | "rejected";

/** What a customer submits for (synthetic) identity verification, plus the reviewer's decision. */
export type KycRecord = {
  full_name: string;
  phone: string;
  city: string;
  id_type: "demo_id";
  id_number_masked: string;
  id_number_hash: string;
  method?: "digilocker" | "manual";
  doc?: { cid: string; sha256: string; name: string; size: number };
  submitted_at: string;
  reviewed_at?: string;
  reviewer_id?: string;
  note?: string;
};

/** Self-declared synthetic financial profile collected at onboarding. */
export type FinanceProfile = {
  monthly_income: number;
  existing_emi: number;
  employment_years: number;
  credit_utilization: number;
  savings_months: number;
  on_time_ratio: number;
  missed_payments_12m: number;
};

export type PaymentMethod = "upi" | "card" | "netbanking" | "wallet";

export type Payment = {
  id: string;
  ref: string;
  user_id: string;
  loan_id: string | null;
  kind: "emi" | "prepay" | "topup" | "disbursal" | "payout";
  direction: "in" | "out";
  amount: number;
  method: PaymentMethod;
  method_detail: string | null;
  status: "success" | "failed";
  tx_hash: string | null;
  created_at: string;
  loan?: { ref: string } | null;
};

export type Installment = {
  n: number;
  due: string;
  amount: number;
  paid: number;
  status: "paid" | "due" | "upcoming" | "overdue";
  late?: boolean; // paid, but after the due date
};

/** Platform repayment history, used by the model and shown to the customer and to lenders. */
export type CreditHistory = {
  loans_total: number;
  loans_active: number;
  loans_closed: number;
  loans_rejected: number;
  borrowed_total: number;
  repaid_total: number;
  outstanding: number;
  installments_due: number;
  installments_on_time: number;
  installments_missed: number;
  on_time_ratio: number | null; // null until at least one installment fell due
};

/** Synthetic financial inputs a borrower submits (never real data). */
export type Applicant = {
  monthly_income: number;
  existing_emi: number;
  on_time_ratio: number; // 0–1
  missed_payments_12m: number;
  employment_years: number;
  credit_utilization: number; // 0–1
  savings_months: number;
};

export type RiskCategory = "Low" | "Medium" | "High";

export type FactorContribution = {
  key: string;
  label: string;
  value: number;
  display: string;
  contribution: number; // log-odds; > 0 raises risk
};

export type RiskResult = {
  pd: number; // probability of default
  score: number; // 300–900
  category: RiskCategory;
  factors: FactorContribution[];
  explanation: string;
  explanation_source: ExplanationSource;
  model_version: string;
  model_hash: string;
  suggested_rate_bps: number;
};

export type LoanStatus = "submitted" | "assessed" | "approved" | "rejected" | "disbursed" | "closed";

export type Loan = {
  id: string;
  ref: string;
  chain_loan_id: number | null;
  borrower_id: string;
  product_id: string | null;
  amount: number;
  tenure_months: number;
  purpose: string | null;
  applicant: Applicant;
  risk: RiskResult | null;
  status: LoanStatus;
  lender_id: string | null;
  decision_reason: string | null;
  rate_bps: number | null;
  total_due: number | null;
  repaid: number;
  agreement_cid: string | null;
  disbursed_at: string | null;
  tenure_days: number | null;
  limit_reviewed?: boolean;
  created_at: string;
  updated_at: string;
  borrower?: { full_name: string | null; email: string | null } | null;
  lender?: { full_name: string | null; email: string | null } | null;
  product?: { name: string } | null;
};

export type LoanProduct = {
  id: string;
  name: string;
  description: string | null;
  min_amount: number;
  max_amount: number;
  max_tenure: number;
  base_rate_bps: number;
  active: boolean;
};

export type LedgerKind =
  | "applied"
  | "risk_assessed"
  | "approved"
  | "rejected"
  | "agreement_stored"
  | "disbursed"
  | "repaid"
  | "document_stored";

export type LedgerEvent = {
  id: number;
  loan_id: string;
  seq: number;
  kind: LedgerKind;
  actor_id: string | null;
  actor_role: string | null;
  payload: Record<string, unknown>;
  prev_hash: string;
  hash: string;
  tx_hash: string | null;
  onchain_status: "pending" | "sending" | "confirmed" | "failed";
  onchain_error: string | null;
  tamper_backup: Record<string, unknown> | null;
  created_at: string;
};

export type EventCheck = {
  seq: number;
  kind: LedgerKind;
  hashValid: boolean; // stored hash == recomputed hash of the stored content
  linkValid: boolean; // prev_hash == previous event's hash
  onchainMatch: boolean | null; // null = not on-chain yet
  ok: boolean;
};

export type LedgerVerification = {
  ok: boolean;
  checks: EventCheck[];
  onchain: { head: string | null; recomputedHead: string | null; headMatch: boolean | null; count: number };
  verifiedAt: string;
};

export type DocumentRow = {
  id: string;
  loan_id: string | null;
  owner_id: string | null;
  kind: "agreement" | "supporting" | "kyc";
  name: string;
  cid: string;
  sha256: string;
  size: number | null;
  mime: string | null;
  created_at: string;
};

export type ContractCall = {
  id: number;
  loan_id: string | null;
  action: string;
  args: Record<string, unknown> | null;
  status: "success" | "reverted";
  error: string | null;
  tx_hash: string | null;
  created_at: string;
};

export type IdentityCredential = {
  "@context": string[];
  type: string[];
  id: string;
  issuer: string;
  issuanceDate: string;
  credentialSubject: {
    id: string;
    name: string;
    role: Role;
    emailVerified: boolean;
    wallet: string | null;
    kycStatus?: KycStatus;
    kycVerifiedAt?: string | null;
    assurance: "demo" | "kyc-reviewed";
  };
  proof: {
    type: "EthereumPersonalSignature2021";
    created: string;
    verificationMethod: string;
    proofPurpose: "assertionMethod";
    proofValue: `0x${string}`;
  };
};
