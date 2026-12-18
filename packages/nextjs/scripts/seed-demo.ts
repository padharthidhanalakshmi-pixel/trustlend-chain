/**
 * Creates the four demo accounts (one per role) used in the README "test credentials".
 * Run after supabase/schema.sql:   cd packages/nextjs && npx tsx --env-file=.env.local scripts/seed-demo.ts
 * Safe to re-run: existing accounts get their role and password reset.
 */
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.DEMO_PASSWORD || "TrustLend@2026";
const USERS = [
  { email: "borrower@trustlend.demo", name: "Asha Borrower", role: "borrower" },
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
    const { error } = await db
      .from("profiles")
      .upsert({ id: user!.id, email: u.email, full_name: u.name, role: u.role, onchain_registered: false });
    if (error) throw error;
    console.log(`✓ ${u.role.padEnd(8)} ${u.email}`);
  }
  console.log(`\nPassword for all demo accounts: ${PASSWORD}`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
