// Frontend → backend client. Every component calls the backend through here.
import type { userDetail } from "@/server/adminUsers";
import type { DocumentItem } from "@/server/documents";
import type { Notice } from "@/server/notifications";
import type { CustomerOverview } from "@/server/overview";
import type {
  Applicant,
  ContractCall,
  CreditHistory,
  DocumentRow,
  FinanceProfile,
  IdentityCredential,
  Installment,
  KycStatus,
  LedgerEvent,
  LedgerVerification,
  Loan,
  LoanProduct,
  Payment,
  PaymentMethod,
  Profile,
  Role,
} from "@/types/app";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  ipfs: {
    uploadFile: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return request<{ cid: string; size: number }>("/api/ipfs", { method: "POST", body: fd });
    },
    uploadJSON: (data: unknown) => {
      const fd = new FormData();
      fd.append("json", JSON.stringify(data));
      return request<{ cid: string; size: number }>("/api/ipfs", { method: "POST", body: fd });
    },
  },
  auth: {
    signupStart: (input: { name: string; email: string; password: string }) =>
      request<{ sent: boolean; resendInSec: number }>("/api/auth/signup/start", json("POST", input)),
    signupVerify: (input: { name: string; email: string; password: string; code: string }) =>
      request<{ userId: string }>("/api/auth/signup/verify", json("POST", input)),
    resetStart: (input: { email: string }) =>
      request<{ sent: boolean; resendInSec: number }>("/api/auth/reset/start", json("POST", input)),
    resetVerify: (input: { email: string; code: string; password: string }) =>
      request<{ reset: boolean }>("/api/auth/reset/verify", json("POST", input)),
  },
  me: () => request<Profile>("/api/me"),
  products: () => request<LoanProduct[]>("/api/products"),
  loans: {
    list: () => request<Loan[]>("/api/loans"),
    get: (id: string) =>
      request<{ loan: Loan; events: LedgerEvent[]; documents: DocumentRow[]; calls: ContractCall[] }>(
        `/api/loans/${id}`,
      ),
    apply: (input: {
      product_id: string;
      amount: number;
      tenure?: string;
      tenure_months?: number;
      purpose?: string;
      applicant?: Applicant;
    }) => request<Loan>("/api/loans", json("POST", input)),
    decide: (id: string, input: { decision: "approve" | "reject"; reason: string; rate_bps?: number }) =>
      request<Loan>(`/api/loans/${id}/decision`, json("POST", input)),
    disburse: (id: string) => request<Loan>(`/api/loans/${id}/disburse`, { method: "POST" }),
    repay: (id: string, amount: number) => request<Loan>(`/api/loans/${id}/repay`, json("POST", { amount })),
    verify: (id: string) => request<LedgerVerification>(`/api/loans/${id}/verify`),
    sync: (id: string, retry = false) =>
      request<{ events: LedgerEvent[] }>(`/api/loans/${id}/sync${retry ? "?retry=1" : ""}`, { method: "POST" }),
    invalid: (id: string, demo: string) =>
      request<{ reverted: boolean; errorName?: string; message: string }>(
        `/api/loans/${id}/invalid`,
        json("POST", { demo }),
      ),
    upload: (id: string, file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return request<DocumentRow>(`/api/loans/${id}/documents`, { method: "POST", body: fd });
    },
  },
  documents: {
    list: () => request<DocumentItem[]>("/api/documents"),
    verify: (id: string) =>
      request<{ match: boolean; expected: string; actual: string; bytes: number; ms: number }>(
        `/api/documents/${id}/verify`,
      ),
  },
  ledger: {
    tamper: (eventId: number, action: "tamper" | "restore") =>
      request<{ tampered?: boolean; restored?: boolean }>("/api/ledger/tamper", json("POST", { eventId, action })),
  },
  identity: {
    get: () =>
      request<{
        profile: Profile;
        partyId: string;
        issuer: { did: string; address: string };
        onchain: { role: number; balance: number; credentialHash: string; revoked: boolean } | null;
        credentialTxUrl: string | null;
      }>("/api/identity"),
    issue: () => request<{ credential: IdentityCredential }>("/api/identity", { method: "POST" }),
    walletMessage: (address: string) => request<{ message: string }>(`/api/identity/wallet?address=${address}`),
    linkWallet: (address: string, signature: string) =>
      request<{ linked: string }>("/api/identity/wallet", json("POST", { address, signature })),
    verify: (credential: unknown) =>
      request<{ ok: boolean; checks: { label: string; ok: boolean; detail: string }[] }>(
        "/api/credential/verify",
        json("POST", { credential }),
      ),
  },
  wallet: {
    get: () => request<{ balance: number; registered: boolean }>("/api/wallet"),
    topUp: () => request<{ balance: number; tx: string }>("/api/wallet", { method: "POST" }),
  },
  admin: {
    users: () => request<(Profile & { created_at: string })[]>("/api/admin/users"),
    setRole: (id: string, role: Role) => request<Profile>("/api/admin/users", json("PATCH", { id, role })),
    user: (id: string) => request<UserDetail>(`/api/admin/users/${id}`),
    block: (id: string, block: boolean, reason = "") =>
      request<{ blocked: boolean }>(
        `/api/admin/users/${id}`,
        json("PATCH", { action: block ? "block" : "unblock", reason }),
      ),
    products: () => request<LoanProduct[]>("/api/admin/products"),
    createProduct: (p: Partial<LoanProduct>) => request<LoanProduct>("/api/admin/products", json("POST", p)),
    updateProduct: (p: Partial<LoanProduct> & { id: string }) =>
      request<LoanProduct>("/api/admin/products", json("PATCH", p)),
    activity: () =>
      request<{
        events: (LedgerEvent & { loan: { ref: string } | null })[];
        calls: (ContractCall & { loan: { ref: string } | null })[];
        relayer: { address: string; eth: number | null };
      }>("/api/admin/activity"),
  },
};

// ───────────── customer app ─────────────

export type CreditReport = CreditHistory & {
  loans: (Loan & { schedule: Installment[] })[];
  profile: {
    full_name: string | null;
    credit_score: number | null;
    credit_limit: number | null;
    kyc_status: KycStatus;
    created_at: string;
  } | null;
};

export type KycQueueItem = Pick<
  Profile,
  | "id"
  | "full_name"
  | "email"
  | "city"
  | "kyc_status"
  | "kyc"
  | "finance"
  | "credit_limit"
  | "credit_score"
  | "created_at"
>;

export type UserDetail = Awaited<ReturnType<typeof userDetail>>;
export type IntentStatus = "pending" | "processing" | "paid" | "failed" | "expired";
export type PhoneIntent = {
  status: IntentStatus;
  error: string | null;
  kind: "emi" | "prepay" | "topup";
  amount: number;
  loan_ref: string | null;
  payer: string;
  expires_at: string;
  tries_left: number;
};

export type LockerCheck = { label: string; ok: boolean; detail: string };
export type LockerRecord = {
  doc_number: string;
  full_name: string;
  dob: string;
  city: string;
  phone: string;
  finance: FinanceProfile;
  bureau_row: number;
};

export const customer = {
  overview: () => request<CustomerOverview>("/api/overview"),
  kyc: {
    get: () =>
      request<{ status: KycStatus; kyc: Profile["kyc"]; finance: FinanceProfile | null; credit_limit: number | null }>(
        "/api/kyc",
      ),
    submit: (fd: FormData) =>
      request<{ status: KycStatus | "mismatch"; checks?: LockerCheck[]; credit_limit?: number }>("/api/kyc", {
        method: "POST",
        body: fd,
      }),
    locker: () =>
      request<{ fetched: boolean; consented: boolean; emailed_at: string | null; record: LockerRecord | null }>(
        "/api/kyc/locker",
      ),
    fetchDetails: (input: { doc_number: string; full_name: string; dob: string; city: string }) =>
      request<{ ok: true; checks: LockerCheck[]; record: LockerRecord; emailed: boolean; email: string }>(
        "/api/kyc/locker/fetch",
        json("POST", input),
      ),
    emailLocker: () => request<{ sent: boolean; email: string }>("/api/kyc/locker", { method: "POST" }),
    checkCard: (fd: FormData) =>
      request<{ ok: boolean; checks: LockerCheck[] }>("/api/kyc/locker/check", { method: "POST", body: fd }),
  },
  pay: (input: {
    kind: "emi" | "prepay" | "topup";
    loanId?: string;
    amount: number;
    method: PaymentMethod;
    detail?: string;
    pin: string;
  }) => request<Payment>("/api/pay", json("POST", input)),
  payments: () => request<Payment[]>("/api/payments"),
  qr: {
    create: (input: { kind: "emi" | "prepay" | "topup"; loanId?: string; amount: number }) =>
      request<{ id: string; token: string; expires_at: string }>("/api/pay/intent", json("POST", input)),
    status: (id: string) =>
      request<{ status: IntentStatus; error: string | null; expires_at: string; payment: Payment | null }>(
        `/api/pay/intent/${id}`,
      ),
    phone: (id: string, t: string) => request<PhoneIntent>(`/api/pay/intent/${id}?t=${encodeURIComponent(t)}`),
    approve: (id: string, t: string, pin: string) =>
      request<{ status: "paid"; ref?: string }>(`/api/pay/intent/${id}/approve`, json("POST", { t, pin })),
  },
  credit: (userId?: string) => request<CreditReport>(`/api/credit${userId ? `?user=${userId}` : ""}`),
  runReminders: () => request<{ checked: number; sent: string[] }>("/api/admin/reminders", json("POST", {})),
  sampleReminder: (to: string, threshold: string) =>
    request<{ sent: boolean }>("/api/admin/reminders", json("POST", { sample: true, to, threshold })),
  notices: () => request<{ items: Notice[]; unread: number }>("/api/notifications"),
  readNotices: () => request<{ ok: boolean }>("/api/notifications", { method: "POST" }),
  policy: () => request<{ ladder: number[]; updated_at: string | null }>("/api/policy"),
  savePolicy: (ladder: number[]) =>
    request<{ ladder: number[]; customers: number }>("/api/policy", json("PUT", { ladder })),
  kycQueue: (status = "pending") => request<KycQueueItem[]>(`/api/admin/kyc?status=${status}`),
  reviewKyc: (userId: string, decision: "approve" | "reject", note: string) =>
    request<{ status: KycStatus; credit_limit?: number; credit_score?: number }>(
      "/api/admin/kyc",
      json("POST", { userId, decision, note }),
    ),
};
