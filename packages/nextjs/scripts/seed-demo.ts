/**
 * Creates the demo accounts used in the README "test credentials".
 * borrower@ is already KYC-verified with a credit line and payment PIN 1234; customer@ starts unverified
 * so the onboarding (KYC) flow can be shown live.
 * Run after supabase/schema.sql:   cd packages/nextjs && npx tsx --env-file=.env.local scripts/seed-demo.ts
 * Safe to re-run: existing accounts get their role and password reset.
 */
import { predict } from "../lib/risk";
import { createClient } from "@supabase/supabase-js";
import { createHmac } from "node:crypto";

const PASSWORD = process.env.DEMO_PASSWORD || "TrustLend@2026";
const USERS = [
  { email: "borrower@trustlend.demo", name: "Asha Borrower", role: "borrower" },
  { email: "customer@trustlend.demo", name: "Kiran Customer", role: "borrower" },
  { email: "lender@trustlend.demo", name: "Vikram Lender", role: "lender" },
  { email: "admin@trustlend.demo", name: "Priya Admin", role: "admin" },
  { email: "auditor@trustlend.demo", name: "Ravi Auditor", role: "auditor" },
] as const;

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function findUser(email: string) {
  for (let page = 1; page < 20; page++) {
    const { data } = await db.auth.admin.listUsers({ page, perPage: 200 });
    const hit = data.users.find(u => u.email === email);
    if (hit || data.users.length < 200) return hit ?? null;
  }
  return null;
}

const DEMO_PIN = "1234";

const DEFAULT_LADDER = [5_000, 10_000, 20_000, 35_000, 50_000, 75_000, 100_000, 150_000];

/**
 * The returning customer has already climbed the limit ladder (on-time repayments).
 * Pick the lowest step that still leaves at least ₹20,000 free above what they currently owe,
 * so the demo can show both an active loan and a new application.
 */
async function returningTier(id: string) {
  const { data: pol } = await db.from("credit_policy").select("ladder").eq("id", 1).maybeSingle();
  const ladder = ((pol?.ladder as number[] | undefined) ?? DEFAULT_LADDER).map(Number);
  const { data: loans } = await db
    .from("loans")
    .select("status, amount, total_due, repaid")
    .eq("borrower_id", id)
    .in("status", ["assessed", "approved", "disbursed"]);
  const inUse = (loans ?? []).reduce(
    (s, l) => s + (l.status === "disbursed" ? Number(l.total_due) - Number(l.repaid) : Number(l.amount)),
    0,
  );
  const idx = ladder.findIndex(v => v - inUse >= 20_000);
  const t = idx < 0 ? ladder.length - 1 : Math.min(Math.max(2, idx), ladder.length - 1);
  return { tier: t, limit: ladder[t] };
}

/** A customer who has already passed KYC: synthetic profile, AI score, ladder limit, payment PIN. */
function verifiedCustomer(id: string, name: string, step: { tier: number; limit: number }) {
  const finance = {
    monthly_income: 55_000,
    existing_emi: 4_000,
    employment_years: 4,
    credit_utilization: 0.28,
    savings_months: 5,
    on_time_ratio: 0.95,
    missed_payments_12m: 0,
  };
  const r = predict(finance, finance.monthly_income * 3, 12);
  const now = new Date().toISOString();
  const mac = (v: string) => createHmac("sha256", process.env.OTP_SECRET!).update(v).digest("base64url");
  return {
    phone: "98******10",
    city: "Hyderabad",
    kyc_status: "verified",
    finance,
    credit_limit: step.limit,
    limit_tier: step.tier,
    kyc_id_hash: createHmac("sha256", process.env.OTP_SECRET!).update("kyc-id:DEMO87654321").digest("base64url"),
    phone_hash: createHmac("sha256", process.env.OTP_SECRET!).update("phone:9876543210").digest("base64url"),
    credit_score: r.score,
    pin_hash: mac(`pin:${id}:${DEMO_PIN}`),
    kyc: {
      full_name: name,
      phone: "98******10",
      city: "Hyderabad",
      id_type: "demo_id",
      id_number_masked: "DEMO****4321",
      submitted_at: now,
      reviewed_at: now,
      note: "Demo account — pre-verified",
    },
  };
}

async function main() {
  for (const u of USERS) {
    let user = await findUser(u.email);
    if (user) {
      await db.auth.admin.updateUserById(user.id, { password: PASSWORD, email_confirm: true });
    } else {
      const { data, error } = await db.auth.admin.createUser({
        email: u.email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { full_name: u.name, role: u.role === "lender" ? "lender" : "borrower" },
      });
      if (error) throw error;
      user = data.user;
    }
    const { data: existing } = await db.from("profiles").select("role").eq("id", user!.id).maybeSingle();
    const { error } = await db.from("profiles").upsert({
      id: user!.id,
      email: u.email,
      full_name: u.name,
      role: u.role,
      ...(existing?.role === u.role ? {} : { onchain_registered: false }),
      ...(u.email.startsWith("borrower@") ? verifiedCustomer(user!.id, u.name, await returningTier(user!.id)) : {}),
      ...(u.email.startsWith("customer@")
        ? {
            kyc_status: "none",
            kyc: null,
            finance: null,
            credit_limit: null,
            credit_score: null,
            limit_tier: 0,
            pin_hash: null,
            kyc_id_hash: null,
            phone_hash: null,
          }
        : {}),
    });
    if (error) throw error;
    console.log(`✓ ${u.role.padEnd(8)} ${u.email}`);
  }
  console.log(`\nPassword for all demo accounts: ${PASSWORD} · borrower payment PIN: ${DEMO_PIN}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
