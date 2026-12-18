// Frontend → backend client. Every component calls the backend through here.
import type {
  Applicant,
  ContractCall,
  DocumentRow,
  IdentityCredential,
  LedgerEvent,
  LedgerVerification,
  Loan,
  LoanProduct,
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
    signupVerify: (input: {
      name: string;
      email: string;
      password: string;
      code: string;
      role: "borrower" | "lender";
    }) => request<{ userId: string }>("/api/auth/signup/verify", json("POST", input)),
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
      tenure_months: number;
      purpose?: string;
      applicant: Applicant;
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
