/**
 * Turns on two-step login (TOTP, works with Microsoft Authenticator) for the demo lender, admin and auditor.
 * Prints each account's setup key to type into the authenticator app ("Other account" → "Enter code manually").
 * Idempotent: accounts that already have a verified authenticator are left alone. Pass --reset to issue new keys.
 *   cd packages/nextjs && npx tsx --env-file=.env.local scripts/setup-mfa.ts [--reset]
 * Keys are also written to .env.local (gitignored) so the smoke tests can log in.
 */
import { totp } from "./totp";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

const PASSWORD = process.env.DEMO_PASSWORD || "TrustLend@2026";
const ACCOUNTS = ["lender", "admin", "auditor"] as const;
const reset = process.argv.includes("--reset");

async function main() {
  const out: string[] = [];
  for (const who of ACCOUNTS) {
    const email = `${who}@trustlend.demo`;
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error: e1 } = await sb.auth.signInWithPassword({ email, password: PASSWORD });
    if (e1) throw new Error(`${email}: ${e1.message}`);
    const { data: list } = await sb.auth.mfa.listFactors();
    const existing = list?.all ?? [];
    if (existing.some(f => f.status === "verified") && !reset) {
      console.log(`• ${email}: authenticator already set up (use --reset for a new key)`);
      continue;
    }
    if (existing.length) {
      // removing a verified factor needs an aal2 session: verify with the stored key first
      const key = process.env[`DEMO_TOTP_${who.toUpperCase()}`];
      const verified = existing.find(f => f.status === "verified");
      if (verified && key) await sb.auth.mfa.challengeAndVerify({ factorId: verified.id, code: totp(key) });
      for (const f of existing) {
        const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
        if (error) throw new Error(`${email}: cannot remove old authenticator: ${error.message}`);
      }
    }
    const { data, error } = await sb.auth.mfa.enroll({
      factorType: "totp",
      issuer: "TrustLend",
      friendlyName: `TrustLend ${who}`,
    });
    if (error) throw new Error(`${email}: ${error.message}`);
    const secret = data.totp.secret;
    const { error: e2 } = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: totp(secret) });
    if (e2) throw new Error(`${email}: verify failed: ${e2.message}`);
    out.push(`DEMO_TOTP_${who.toUpperCase()}=${secret}`);
    console.log(`✓ ${email.padEnd(24)} setup key: ${secret.match(/.{1,4}/g)!.join(" ")}`);
  }
  if (out.length) {
    const path = ".env.local";
    let env = fs.readFileSync(path, "utf8");
    for (const line of out) {
      const k = line.split("=")[0];
      env = new RegExp(`^${k}=.*$`, "m").test(env)
        ? env.replace(new RegExp(`^${k}=.*$`, "m"), line)
        : `${env.trimEnd()}\n${line}\n`;
    }
    fs.writeFileSync(path, env);
    console.log("\nKeys saved to .env.local for the smoke tests.");
  }
}

main().catch(e => {
  console.error(e.message ?? e);
  process.exit(1);
});
