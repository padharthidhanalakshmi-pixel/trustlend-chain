/**
 * Gives an existing account a role. Signup only offers borrower/lender; use this to create the first admin
 * (after that, the admin can assign roles from Admin → Users).
 *   cd packages/nextjs && npx tsx --env-file=.env.local scripts/set-role.ts you@example.com admin
 */
import { createClient } from "@supabase/supabase-js";

const ROLES = ["borrower", "lender", "admin", "auditor"];

async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !ROLES.includes(role)) {
    console.error(`Usage: set-role.ts <email> <${ROLES.join("|")}>`);
    process.exit(1);
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  // Changing role resets the on-chain registration; the app re-registers the party on next visit.
  const { data, error } = await db
    .from("profiles")
    .update({ role, onchain_registered: false, credential: null, credential_tx: null })
    .eq("email", email.trim().toLowerCase())
    .select("email, role");
  if (error) throw error;
  if (!data.length) throw new Error(`No account found for ${email}. Sign up first.`);
  console.log(`✓ ${data[0].email} is now ${data[0].role}`);
}

main().catch(e => {
  console.error(e.message ?? e);
  process.exit(1);
});
