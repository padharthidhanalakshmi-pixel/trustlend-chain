/**
 * End-to-end smoke test against a running app (local or deployed) and the real contract.
 * Creates throwaway borrower / lender / auditor accounts, walks one loan through its whole life, then deletes
 * the accounts and their rows again (the on-chain events stay on Sepolia, as on any blockchain).
 *   cd packages/nextjs && npx tsx --env-file=.env.local scripts/smoke-e2e.ts [baseUrl]
 */
import { createClient } from "@supabase/supabase-js";

const BASE = process.argv[2] || "http://localhost:3000";
const PASSWORD = `Smoke-${crypto.randomUUID()}`;
const RUN = Date.now().toString(36);
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const REF = URL.match(/https:\/\/([^.]+)\./)![1];
const CHUNK = 3180;

const admin = createClient(URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const created: string[] = [];

async function makeUser(role: "borrower" | "lender" | "auditor") {
  const email = `smoke-${role}-${RUN}@trustlend.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: `Smoke ${role}`, role: role === "lender" ? "lender" : "borrower" },
  });
  if (error) throw error;
  created.push(data.user.id);
  const { error: e2 } = await admin
    .from("profiles")
    .upsert({ id: data.user.id, email, full_name: `Smoke ${role}`, role, onchain_registered: false });
  if (e2) throw e2;
  return email;
}

async function cleanup() {
  // Borrower first: deleting it cascades its loans, ledger events, documents and call logs.
  for (const id of created) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  if (created.length) console.log(`\n(cleaned up ${created.length} temporary accounts)`);
}

async function cookieFor(email: string) {
  const sb = createClient(URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  const value = "base64-" + Buffer.from(JSON.stringify(data.session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  if (value.length <= CHUNK) return `${name}=${value}`;
  const parts: string[] = [];
  for (let i = 0; i * CHUNK < value.length; i++) parts.push(`${name}.${i}=${value.slice(i * CHUNK, (i + 1) * CHUNK)}`);
  return parts.join("; ");
}

function client(cookie: string) {
  return async <T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const res = await fetch(BASE + path, {
      method: init.method ?? (init.body ? "POST" : "GET"),
      headers: { cookie, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} → ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : (undefined as T);
  };
}

const step = (msg: string) => console.log(`\n▶ ${msg}`);
const ok = (msg: string) => console.log(`  ✓ ${msg}`);

async function waitSynced(call: ReturnType<typeof client>, id: string) {
  for (let i = 0; i < 40; i++) {
    const { events } = await call<{ events: { kind: string; onchain_status: string }[] }>(`/api/loans/${id}/sync`, {
      method: "POST",
    });
    const pending = events.filter(e => e.onchain_status !== "confirmed");
    if (events.some(e => e.onchain_status === "failed")) throw new Error("an event failed to anchor on-chain");
    if (!pending.length) return events;
    await new Promise(r => setTimeout(r, 4000));
  }
  throw new Error("timed out waiting for on-chain confirmation");
}

async function main() {
  console.log(`TrustLend smoke test → ${BASE}`);
  const borrower = client(await cookieFor(await makeUser("borrower")));
  const lender = client(await cookieFor(await makeUser("lender")));
  const auditor = client(await cookieFor(await makeUser("auditor")));

  step("Identity: issue and verify the borrower's credential");
  const { credential } = await borrower<{ credential: unknown }>("/api/identity", { method: "POST" });
  // The hash is anchored in the background; the Identity page waits for it the same way.
  for (let i = 0; i < 30; i++) {
    const { profile } = await borrower<{ profile: { credential_tx: string | null } }>("/api/identity");
    if (profile.credential_tx) break;
    await new Promise(r => setTimeout(r, 3000));
  }
  const vc = await borrower<{ ok: boolean }>("/api/credential/verify", { body: { credential } });
  ok(`credential issued, verifies: ${vc.ok}`);
  const forged = JSON.parse(JSON.stringify(credential));
  forged.credentialSubject.role = "admin";
  const bad = await borrower<{ ok: boolean }>("/api/credential/verify", { body: { credential: forged } });
  ok(`forged copy (role → admin) verifies: ${bad.ok}`);

  step("Borrower applies; the ML model scores it");
  const products =
    await borrower<{ id: string; name: string; min_amount: number; max_amount: number; max_tenure: number }[]>(
      "/api/products",
    );
  const p = products[0];
  const amount = Math.min(Math.max(50_000, Number(p.min_amount)), Number(p.max_amount));
  const loan = await borrower<any>("/api/loans", {
    body: {
      product_id: p.id,
      amount,
      tenure_months: Math.min(12, Number(p.max_tenure)),
      purpose: "Smoke test",
      applicant: {
        monthly_income: 85_000,
        existing_emi: 6_000,
        on_time_ratio: 0.98,
        missed_payments_12m: 0,
        employment_years: 7,
        credit_utilization: 0.18,
        savings_months: 6,
      },
    },
  });
  ok(`${loan.ref}: ₹${amount} on "${p.name}" → ${loan.risk?.category} risk, score ${loan.risk?.score}`);
  ok(`explanation (${loan.risk?.explanation_source}): ${loan.risk?.explanation}`);
  await waitSynced(borrower, loan.id);
  ok("applied + risk_assessed anchored on Sepolia");

  step("Invalid action: lender identity tries to apply (contract should reject)");
  const inv1 = await lender<any>(`/api/loans/${loan.id}/invalid`, { body: { demo: "reapply_as_lender" } });
  ok(`reverted=${inv1.reverted} ${inv1.errorName ?? ""} — ${inv1.message}`);

  step("Lender approves → agreement PDF pinned to IPFS");
  await lender(`/api/loans/${loan.id}/decision`, { body: { decision: "approve", reason: "Low risk, healthy DTI" } });
  await waitSynced(lender, loan.id);
  let detail = await lender<any>(`/api/loans/${loan.id}`);
  ok(`status ${detail.loan.status}, agreement CID ${detail.loan.agreement_cid}`);
  const doc = detail.documents[0];
  const docCheck = await lender<any>(`/api/documents/${doc.id}/verify`);
  ok(`agreement bytes from IPFS match stored sha256: ${docCheck.match}`);

  step("Lender disburses");
  await lender(`/api/loans/${loan.id}/disburse`, { method: "POST" });
  await waitSynced(lender, loan.id);
  ok("disbursed and anchored");

  step("Invalid actions on repayment");
  for (const demo of ["repay_too_much", "repay_zero", "disburse_by_other"]) {
    const r = await borrower<any>(`/api/loans/${loan.id}/invalid`, { body: { demo } });
    ok(`${demo}: reverted=${r.reverted} ${r.errorName ?? ""}`);
  }

  step("Borrower repays in two parts");
  detail = await borrower<any>(`/api/loans/${loan.id}`);
  const due = Number(detail.loan.total_due) - Number(detail.loan.repaid);
  const first = Math.floor(due / 2);
  await borrower(`/api/loans/${loan.id}/repay`, { body: { amount: first } });
  await borrower(`/api/loans/${loan.id}/repay`, { body: { amount: due - first } });
  await waitSynced(borrower, loan.id);
  detail = await borrower<any>(`/api/loans/${loan.id}`);
  ok(`status ${detail.loan.status}, repaid ₹${detail.loan.repaid} of ₹${detail.loan.total_due}`);

  step("Auditor: verify ledger, tamper one event, verify again, restore");
  const v1 = await auditor<any>(`/api/loans/${loan.id}/verify`);
  ok(`intact: ${v1.ok} (${v1.checks.length} events, on-chain head match: ${v1.onchain.headMatch})`);
  const target = detail.events[1];
  await auditor("/api/ledger/tamper", { body: { eventId: target.id, action: "tamper" } });
  const v2 = await auditor<any>(`/api/loans/${loan.id}/verify`);
  const broken = v2.checks.find((e: any) => !e.ok);
  ok(`after tampering: valid=${v2.ok}, first bad event seq ${broken?.seq}`);
  await auditor("/api/ledger/tamper", { body: { eventId: target.id, action: "restore" } });
  const v3 = await auditor<any>(`/api/loans/${loan.id}/verify`);
  ok(`after restore: valid=${v3.ok}`);

  console.log("\nAll steps completed.");
}

main()
  .catch(e => {
    console.error("\n✗", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(cleanup);
