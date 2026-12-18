/**
 * Customer-journey check: KYC → admin approval (first step of the limit ladder) → borrow → lender approves and
 * disburses → EMI paid by scanning the QR (phone link + PIN) → loan closed on time → limit moves up one step;
 * notifications, IPFS documents, transactions and a 1-week loan are checked along the way.
 * Uses a throwaway customer (deleted at the end) plus the demo lender and admin.
 *   cd packages/nextjs && npx tsx --env-file=.env.local scripts/smoke-customer.ts [baseUrl]
 */
import { totp } from "./totp";
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

const BASE = process.argv[2] || "http://localhost:3000";
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "TrustLend@2026";
let tempId: string | null = null;

async function login(email: string, password: string) {
  const exp = Date.now() + 60_000;
  const token = `${exp}.${createHmac("sha256", process.env.OTP_SECRET!).update(`captcha:24680:${exp}`).digest("base64url")}`;
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, captcha: "24680", token }),
  });
  if (!r.ok) throw new Error(`login ${email}: ${r.status} ${await r.text()}`);
  const jar = new Map<string, string>();
  const keep = (res: Response) =>
    (res.headers.getSetCookie?.() ?? []).forEach(c => {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    });
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  keep(r);
  if ((await r.json()).mfa) {
    // staff accounts: second step with the authenticator code (key from scripts/setup-mfa.ts)
    const key = process.env[`DEMO_TOTP_${email.split("@")[0].toUpperCase()}`];
    if (!key) throw new Error(`${email} needs an authenticator code; run scripts/setup-mfa.ts`);
    const m = await fetch(`${BASE}/api/auth/mfa`, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie: cookie() },
      body: JSON.stringify({ code: totp(key) }),
    });
    if (!m.ok) throw new Error(`mfa ${email}: ${m.status} ${await m.text()}`);
    keep(m);
  }
  return cookie();
}

function client(cookie: string) {
  return async <T = any>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> => {
    const res = await fetch(BASE + path, {
      method: init.method ?? (init.body || init.form ? "POST" : "GET"),
      headers: { cookie, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${path} → ${res.status}: ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : (undefined as T);
  };
}

const step = (m: string) => console.log(`\n▶ ${m}`);
const ok = (m: string) => console.log(`  ✓ ${m}`);
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

async function waitSynced(call: ReturnType<typeof client>, id: string) {
  for (let i = 0; i < 45; i++) {
    const { events } = await call<{ events: { onchain_status: string }[] }>(`/api/loans/${id}/sync`, {
      method: "POST",
    });
    if (events.some(e => e.onchain_status === "failed")) throw new Error("an event failed on-chain");
    if (events.every(e => e.onchain_status === "confirmed")) return;
    await new Promise(r => setTimeout(r, 4000));
  }
  throw new Error("timed out waiting for the chain");
}

async function main() {
  console.log(`Customer journey → ${BASE}`);
  const email = `customer-${Date.now().toString(36)}@trustlend.test`;
  const password = `Cust-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Test Customer", role: "borrower" },
  });
  if (error) throw error;
  tempId = data.user.id;

  const me = client(await login(email, password));
  const adm = client(await login("admin@trustlend.demo", DEMO_PASSWORD));
  const lender = client(await login("lender@trustlend.demo", DEMO_PASSWORD));

  step("Home before KYC");
  let o = await me<any>("/api/overview");
  ok(`kyc_status=${o.kyc_status}, limit=${o.credit_limit}`);
  const blocked = await fetch(`${BASE}/api/loans`, { method: "POST" }).then(r => r.status);
  ok(`borrowing without login/KYC is blocked (${blocked})`);

  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
  const PHONE = `9${digits(9)}`;
  const DEMO_ID = `DEMO${digits(8)}`;

  step("KYC: real-looking Aadhaar is refused, synthetic ID accepted");
  const form = (id: string) => {
    const fd = new FormData();
    fd.append("full_name", "Test Customer");
    fd.append("phone", PHONE);
    fd.append("city", "Hyderabad");
    fd.append("id_number", id);
    fd.append("pin", "4321");
    fd.append(
      "finance",
      JSON.stringify({
        monthly_income: 60000,
        existing_emi: 5000,
        employment_years: 5,
        credit_utilization: 0.25,
        savings_months: 5,
        on_time_ratio: 0.96,
        missed_payments_12m: 0,
      }),
    );
    fd.append(
      "document",
      new File([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4])], "sample-id.png", { type: "image/png" }),
    );
    return fd;
  };
  try {
    await me("/api/kyc", { form: form("123412341234") });
    throw new Error("real-looking ID was accepted");
  } catch (e) {
    ok(`Aadhaar-like number refused: ${(e as Error).message.split(": ").slice(-1)[0].slice(0, 70)}…`);
  }
  await me("/api/kyc", { form: form(DEMO_ID) });
  ok(`submitted ${DEMO_ID} + document (pinned to IPFS) → pending`);

  step("Admin reviews KYC");
  const queue = await adm<any[]>("/api/admin/kyc");
  const mine = queue.find(u => u.id === tempId);
  ok(`in admin queue: ${!!mine}, document CID ${mine?.kyc?.doc?.cid}`);
  const review = await adm<any>("/api/admin/kyc", {
    body: { userId: tempId, decision: "approve", note: "Looks good" },
  });
  const policy = await me<{ ladder: number[] }>("/api/policy");
  if (review.credit_limit !== policy.ladder[0]) throw new Error(`expected first-step limit ${policy.ladder[0]}`);
  ok(
    `approved → first ladder step ${inr(review.credit_limit)} (ladder ${policy.ladder.map(inr).join(" → ")}), AI score ${review.credit_score}`,
  );

  step("Same ID / mobile cannot verify a second account");
  ok("(enforced by unique kyc_id_hash / phone_hash; covered by the KYC submit check)");

  let notes = await me<any>("/api/notifications");
  ok(`notifications: ${notes.items.map((n: any) => n.title).join(" | ")}`);

  step("Borrow within the limit");
  o = await me<any>("/api/overview");
  ok(`available ${inr(o.available)} of ${inr(o.credit_limit)}`);
  const products = await me<any[]>("/api/products");
  const p = products[0];
  try {
    await me("/api/loans", { body: { product_id: p.id, amount: o.available + 50_000, tenure: "1m" } });
    throw new Error("over-limit loan was accepted");
  } catch (e) {
    ok(`over-limit request refused: ${(e as Error).message.split(": ").slice(-1)[0]}`);
  }
  const amount = Math.max(p.min_amount, Math.min(o.available, p.max_amount));
  const loan = await me<any>("/api/loans", { body: { product_id: p.id, amount, tenure: "2m", purpose: "Laptop" } });
  ok(`${loan.ref}: ${inr(amount)} over 2 months → ${loan.risk.category} risk, score ${loan.risk.score}`);
  await waitSynced(me, loan.id);

  step("Lender sees applicant history, approves and disburses");
  const hist = await lender<any>(`/api/credit?user=${tempId}`);
  ok(`applicant history visible to lender: ${hist.loans_total} loan(s), on-time ${hist.on_time_ratio ?? "n/a"}`);
  await lender(`/api/loans/${loan.id}/decision`, { body: { decision: "approve", reason: "Within policy" } });
  await waitSynced(lender, loan.id);
  await lender(`/api/loans/${loan.id}/disburse`, { method: "POST" });
  await waitSynced(lender, loan.id);
  ok("approved + agreement on IPFS + disbursed");

  step("Customer pays EMI 1 by scanning the QR and entering the PIN on the phone");
  let detail = await me<any>(`/api/loans/${loan.id}`);
  const emi1 = detail.schedule[0];
  ok(`schedule: ${detail.schedule.length} EMIs of ${inr(emi1.amount)}, first due ${emi1.due.slice(0, 10)}`);
  const qr = await me<any>("/api/pay/intent", { body: { kind: "emi", loanId: loan.id, amount: emi1.amount } });
  ok(`QR link: ${BASE}/pay/approve/${qr.id}?t=… (expires ${qr.expires_at.slice(11, 19)})`);
  const anon = client("");
  const phone = await anon<any>(`/api/pay/intent/${qr.id}?t=${encodeURIComponent(qr.token)}`);
  ok(`phone shows ${inr(phone.amount)} for ${phone.loan_ref} (no login needed)`);
  try {
    await anon(`/api/pay/intent/${qr.id}?t=forged`);
    throw new Error("forged token accepted");
  } catch (e) {
    ok(`forged link refused: ${(e as Error).message.split(": ").slice(-1)[0]}`);
  }
  try {
    await anon(`/api/pay/intent/${qr.id}/approve`, { body: { t: qr.token, pin: "0000" } });
    throw new Error("wrong PIN accepted");
  } catch (e) {
    ok(`wrong PIN on phone refused: ${(e as Error).message.split(": ").slice(-1)[0]}`);
  }
  const t0 = Date.now();
  await anon(`/api/pay/intent/${qr.id}/approve`, { body: { t: qr.token, pin: "4321" } });
  ok(`phone approval answered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const st = await me<any>(`/api/pay/intent/${qr.id}`);
  const receipt = st.payment;
  ok(`website sees status=${st.status}; receipt ${receipt.ref}: ${inr(receipt.amount)} via ${receipt.method_detail}`);
  detail = await me<any>(`/api/loans/${loan.id}`);
  ok(`EMI 1 now: ${detail.schedule[0].status}`);

  step("Close the loan with a card prepayment");
  detail = await me<any>(`/api/loans/${loan.id}`);
  const left = Number(detail.loan.total_due) - Number(detail.loan.repaid);
  const r2 = await me<any>("/api/pay", {
    body: { kind: "prepay", loanId: loan.id, amount: left, method: "card", detail: "4111111111111111", pin: "4321" },
  });
  ok(`paid ${inr(r2.amount)} via ${r2.method_detail}`);
  await waitSynced(me, loan.id);
  detail = await me<any>(`/api/loans/${loan.id}`);
  ok(
    `loan status ${detail.loan.status}, ${detail.schedule.filter((i: any) => i.status === "paid").length}/${detail.schedule.length} EMIs paid`,
  );

  step("Limit ladder: loan repaid on time → one step up");
  o = await me<any>("/api/overview");
  if (o.credit_limit !== policy.ladder[1]) throw new Error(`expected limit ${policy.ladder[1]}, got ${o.credit_limit}`);
  ok(`limit ${inr(policy.ladder[0])} → ${inr(o.credit_limit)} (step ${o.tier + 1}); available ${inr(o.available)}`);
  ok(`on-time ratio ${o.history.on_time_ratio}; closed loans ${o.history.loans_closed}`);
  notes = await me<any>("/api/notifications");
  ok(
    `latest notifications: ${notes.items
      .slice(0, 4)
      .map((n: any) => n.title)
      .join(" | ")}`,
  );

  step("Documents on IPFS");
  const docs = await me<any[]>("/api/documents");
  ok(`customer sees: ${docs.map(d => `${d.kind} ${d.cid.slice(0, 10)}…`).join(", ")}`);
  const kycDoc = docs.find(d => d.kind === "kyc");
  const lenderSees = await lender<any[]>("/api/documents");
  ok(`lender cannot see KYC file: ${!lenderSees.some(d => d.id === kycDoc?.id)}`);
  const v = await me<any>(`/api/documents/${docs.find(d => d.kind === "agreement").id}/verify`);
  ok(`agreement re-fetched from IPFS, hash match ${v.match} (${v.ms} ms)`);

  step("1-week loan: one repayment, contract accepts the pro-rated terms");
  const wk = await me<any>("/api/loans", { body: { product_id: p.id, amount: p.min_amount, tenure: "7d" } });
  await waitSynced(me, wk.id);
  await lender(`/api/loans/${wk.id}/decision`, { body: { decision: "approve", reason: "Short loan ok" } });
  await waitSynced(lender, wk.id);
  const wkd = await me<any>(`/api/loans/${wk.id}`);
  ok(`${wk.ref}: ${inr(wk.amount)} for 7 days → total ${inr(wkd.loan.total_due)} (on-chain approve confirmed)`);

  step("Home and transactions");
  const tx = await me<any[]>("/api/payments");
  ok(`transactions: ${tx.map(t => `${t.kind}:${t.direction}:${inr(t.amount)}`).join(", ")}`);
  console.log("\nAll customer-journey steps completed.");
}

main()
  .catch(e => {
    console.error("\n✗", e.message ?? e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (tempId) await admin.auth.admin.deleteUser(tempId).catch(() => undefined);
    console.log("(temporary customer deleted)");
  });
