import { CHAIN, ROLE_ENUM, partyId, readParty, send } from "./chain";
import { canonical, logCall } from "./ledger";
import { displayName } from "./roles";
import { createAdminClient } from "./supabaseAdmin";
import type { IdentityCredential, Profile } from "@/types/app";
import "server-only";
import { type Address, type Hex, keccak256, recoverMessageAddress, toHex, verifyMessage } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/** Demo credits each new party receives so the lending flow can run end to end (test units only). */
const STARTING_CREDITS = { lender: 1_000_000, borrower: 25_000 } as const;

const issuerAccount = () => privateKeyToAccount(process.env.RELAYER_PRIVATE_KEY as Hex);
export const issuerDid = () => `did:ethr:${CHAIN.id === 11155111 ? "sepolia:" : ""}${issuerAccount().address}`;

/**
 * Registers the user's role on-chain (and gives demo credits) once. Waits for the transactions,
 * so call it in the background right after sign-in and again before any loan action.
 */
const inflight = new Map<string, Promise<void>>();

export async function ensureParty(profile: Profile) {
  if (profile.onchain_registered) return;
  // One registration per user at a time: a background call and a request can overlap.
  const running = inflight.get(profile.id);
  if (running) return running;
  const job = registerParty(profile).finally(() => inflight.delete(profile.id));
  inflight.set(profile.id, job);
  return job;
}

async function registerParty(profile: Profile) {
  const db = createAdminClient();
  const { data: fresh } = await db.from("profiles").select("onchain_registered").eq("id", profile.id).single();
  if (fresh?.onchain_registered) return;
  const id = partyId(profile.id);
  const onchain = await readParty(id);
  if (onchain.role !== ROLE_ENUM[profile.role]) {
    const { hash } = await send("registerParty", [id, ROLE_ENUM[profile.role]]);
    await logCall({
      actor_id: profile.id,
      action: "registerParty",
      args: { role: profile.role },
      status: "success",
      tx_hash: hash,
    });
  }
  const credits = STARTING_CREDITS[profile.role as keyof typeof STARTING_CREDITS];
  if (credits && onchain.balance === 0) {
    const { hash } = await send("mintCredits", [id, BigInt(credits)]);
    await logCall({
      actor_id: profile.id,
      action: "mintCredits",
      args: { amount: credits },
      status: "success",
      tx_hash: hash,
    });
  }
  await db.from("profiles").update({ onchain_registered: true, party_id: id }).eq("id", profile.id);
}

/** W3C-style verifiable credential, signed by the platform key (EIP-191) — demo assurance only. */
export async function issueCredential(profile: Profile) {
  const issuer = issuerAccount();
  const now = new Date().toISOString();
  const unsigned = {
    "@context": ["https://www.w3.org/2018/credentials/v1"],
    type: ["VerifiableCredential", "TrustLendDemoIdentity"],
    id: `urn:trustlend:credential:${profile.id}:${Date.now()}`,
    issuer: issuerDid(),
    issuanceDate: now,
    credentialSubject: {
      id: `did:trustlend:${partyId(profile.id)}`,
      name: displayName(profile),
      role: profile.role,
      emailVerified: true,
      wallet: profile.wallet_address,
      kycStatus: profile.kyc_status,
      kycVerifiedAt: profile.kyc_status === "verified" ? (profile.kyc?.reviewed_at ?? null) : null,
      assurance: profile.kyc_status === "verified" ? ("kyc-reviewed" as const) : ("demo" as const),
    },
  };
  const proofValue = await issuer.signMessage({ message: canonical(unsigned) });
  const credential: IdentityCredential = {
    ...unsigned,
    proof: {
      type: "EthereumPersonalSignature2021",
      created: now,
      verificationMethod: `${issuerDid()}#controller`,
      proofPurpose: "assertionMethod",
      proofValue,
    },
  };
  await createAdminClient().from("profiles").update({ credential, credential_tx: null }).eq("id", profile.id);
  return credential;
}

export const credentialHash = (c: IdentityCredential) => keccak256(toHex(canonical(c)));

/** Anchors the credential hash on-chain (background). */
export async function anchorCredential(profile: Profile, credential: IdentityCredential) {
  const { hash } = await send("issueCredential", [partyId(profile.id), credentialHash(credential)]);
  await createAdminClient().from("profiles").update({ credential_tx: hash }).eq("id", profile.id);
  await logCall({ actor_id: profile.id, action: "issueCredential", status: "success", tx_hash: hash });
}

export type CredentialCheck = { label: string; ok: boolean; detail: string };

/** Anyone can verify: signature → issuer, issuer → this platform, hash → on-chain registry, not revoked. */
export async function verifyCredential(c: IdentityCredential): Promise<{ ok: boolean; checks: CredentialCheck[] }> {
  const checks: CredentialCheck[] = [];
  const { proof, ...unsigned } = c;
  let signer: Address | null = null;
  try {
    signer = await recoverMessageAddress({ message: canonical(unsigned), signature: proof.proofValue });
  } catch {
    // malformed signature
  }
  const expected = issuerAccount().address;
  checks.push({
    label: "Signature is valid",
    ok: !!signer,
    detail: signer ? `Signed by ${signer}` : "Signature could not be recovered — the credential was altered.",
  });
  checks.push({
    label: "Issued by TrustLend",
    ok: signer?.toLowerCase() === expected.toLowerCase() && c.issuer === issuerDid(),
    detail: `Expected issuer ${issuerDid()}`,
  });

  const subject = c.credentialSubject.id.replace("did:trustlend:", "") as Hex;
  let anchored = false;
  let revoked = false;
  try {
    const party = await readParty(subject);
    anchored = party.credentialHash.toLowerCase() === credentialHash(c).toLowerCase();
    revoked = party.revoked;
  } catch {
    // chain unreachable
  }
  checks.push({
    label: "Anchored on blockchain",
    ok: anchored,
    detail: anchored
      ? "Credential hash matches the one stored in the LoanManager contract."
      : "Hash not found on-chain (still being anchored, superseded by a newer credential, or altered).",
  });
  checks.push({ label: "Not revoked", ok: !revoked, detail: revoked ? "This credential was revoked." : "Active." });
  return { ok: checks.every(x => x.ok), checks };
}

export const walletLinkMessage = (userId: string, address: string) =>
  `TrustLend: link wallet ${address.toLowerCase()} to account ${userId}`;

export async function verifyWalletLink(userId: string, address: Address, signature: Hex) {
  return verifyMessage({ address, message: walletLinkMessage(userId, address), signature });
}
