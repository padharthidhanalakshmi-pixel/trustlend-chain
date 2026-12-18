"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, ErrorNote, inr, shortHash } from "./ui";
import { ConnectCTA } from "@/components/WalletButton";
import { api } from "@/lib/api";
import { explorerAddressUrl } from "@/lib/utils";
import {
  BadgeCheck,
  Copy,
  Download,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useAccount, useSignMessage } from "wagmi";
import { notification } from "~~/utils/scaffold-eth";

type IdentityData = Awaited<ReturnType<typeof api.identity.get>>;
const ROLE_NAMES = ["Not registered", "Borrower", "Lender", "Admin", "Auditor"];

export default function IdentityView() {
  const [data, setData] = useState<IdentityData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);

  const load = useCallback(
    () =>
      api.identity
        .get()
        .then(setData)
        .catch(e => setError(e.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  // Poll until the credential hash is anchored on-chain.
  const anchoring = !!data?.profile.credential && !data.profile.credential_tx;
  useEffect(() => {
    if (!anchoring) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [anchoring, load]);

  async function issue() {
    setIssuing(true);
    setError(null);
    try {
      await api.identity.issue();
      notification.success("Credential signed — anchoring its hash on-chain");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setIssuing(false);
    }
  }

  if (!data)
    return error ? (
      <ErrorNote>{error}</ErrorNote>
    ) : (
      <Loader2 className="mx-auto mt-20 size-6 animate-spin text-ink/40" />
    );
  const { profile, onchain } = data;
  const cred = profile.credential;
  const json = cred ? JSON.stringify(cred, null, 2) : "";

  return (
    <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
      <div className="space-y-6">
        {/* identity card */}
        <div className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#3a2414,#7a3f26_55%,#e07a6a)] p-6 text-white shadow-[0_30px_70px_rgb(0_0_0/0.24)]">
          <div aria-hidden className="absolute -right-16 -top-16 size-56 rounded-full bg-white/20 blur-[60px]" />
          <div className="relative flex items-start justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">TrustLend demo identity</p>
              <p className="mt-3 text-2xl font-black">{profile.full_name || profile.email}</p>
              <p className="text-sm text-white/80">{profile.email}</p>
            </div>
            <Fingerprint className="size-10 text-white/80" />
          </div>
          <div className="relative mt-6 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/60">Role</p>
              <p className="font-extrabold capitalize">{profile.role}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-white/60">On-chain role</p>
              <p className="font-extrabold">{onchain ? ROLE_NAMES[onchain.role] : "…"}</p>
            </div>
            <div className="col-span-2">
              <p className="text-[11px] uppercase tracking-wider text-white/60">Decentralised identifier</p>
              <p className="truncate font-mono text-xs">did:trustlend:{data.partyId}</p>
            </div>
          </div>
          <div className="relative mt-5 flex items-center gap-2 rounded-2xl bg-white/15 px-3 py-2 text-xs font-bold backdrop-blur">
            {cred ? (
              profile.credential_tx ? (
                <>
                  <BadgeCheck className="size-4" /> Signed credential anchored on Ethereum Sepolia
                </>
              ) : (
                <>
                  <Loader2 className="size-4 animate-spin" /> Signed — anchoring hash on-chain…
                </>
              )
            ) : (
              <>
                <KeyRound className="size-4" /> No credential issued yet
              </>
            )}
          </div>
        </div>

        <Card
          title="Verifiable credential"
          subtitle="W3C VC data model, signed with the platform's Ethereum key (EIP-191). Its hash is stored in the smart contract."
          action={
            <button className="btn-main !py-2 text-xs" onClick={issue} disabled={issuing}>
              {issuing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : cred ? (
                <RefreshCw className="size-3.5" />
              ) : (
                <KeyRound className="size-3.5" />
              )}
              {cred ? "Re-issue" : "Issue credential"}
            </button>
          }
        >
          {error && <ErrorNote>{error}</ErrorNote>}
          {cred ? (
            <>
              <pre className="max-h-72 overflow-auto rounded-xl bg-black/40 ring-1 ring-mist p-4 text-[11px] leading-relaxed text-ocean/80">
                {json}
              </pre>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  className="btn-line !py-1.5 text-xs"
                  onClick={() => {
                    navigator.clipboard.writeText(json);
                    notification.success("Credential copied");
                  }}
                >
                  <Copy className="size-3.5" /> Copy JSON
                </button>
                <a
                  className="btn-line !py-1.5 text-xs"
                  download={`trustlend-credential.json`}
                  href={`data:application/json;charset=utf-8,${encodeURIComponent(json)}`}
                >
                  <Download className="size-3.5" /> Download
                </a>
                {profile.credential_tx ? (
                  <Link
                    className="btn-line !py-1.5 text-xs"
                    href="/verify"
                    onClick={() => sessionStorage.setItem("trustlend:credential", json)}
                  >
                    <ShieldCheck className="size-3.5" /> Verify it publicly
                  </Link>
                ) : (
                  <span className="btn-line pointer-events-none !py-1.5 text-xs opacity-60">
                    <Loader2 className="size-3.5 animate-spin" /> Verify — waiting for on-chain anchor
                  </span>
                )}
                {data.credentialTxUrl && (
                  <a className="btn-line !py-1.5 text-xs" href={data.credentialTxUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" /> Anchor tx
                  </a>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-ink/55">
              Issue your credential to get a signed, verifiable proof of your demo identity and role.
            </p>
          )}
        </Card>
      </div>

      <div className="space-y-6">
        <Card
          title="On-chain identity"
          subtitle="Stored in LoanManager.sol — only a hash of your account id, never personal data."
        >
          <dl className="space-y-3 text-sm">
            <Row k="Party id (bytes32)" v={<span className="font-mono text-xs">{shortHash(data.partyId, 12)}</span>} />
            <Row k="Registered role" v={onchain ? ROLE_NAMES[onchain.role] : "—"} />
            <Row k="Demo credits" v={onchain ? inr(onchain.balance) : "—"} />
            <Row
              k="Credential hash"
              v={
                <span className="font-mono text-xs">
                  {onchain?.credentialHash && !/^0x0+$/.test(onchain.credentialHash)
                    ? shortHash(onchain.credentialHash, 10)
                    : "—"}
                </span>
              }
            />
            <Row
              k="Issuer"
              v={
                <a
                  className="inline-flex items-center gap-1 font-mono text-xs text-ocean hover:underline"
                  href={explorerAddressUrl(data.issuer.address) ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                >
                  {shortHash(data.issuer.address, 6)} <ExternalLink className="size-3" />
                </a>
              }
            />
          </dl>
          {!profile.onchain_registered && (
            <p className="mt-4 text-xs text-ink/45">Registering your role on-chain in the background…</p>
          )}
        </Card>
        <WalletLink linked={profile.wallet_address} onLinked={load} />
        <Card title="Role-based access">
          <ul className="space-y-2 text-sm text-ink/70">
            <li>
              <b className="text-ink">Borrower</b> — apply, view own loans, repay
            </li>
            <li>
              <b className="text-ink">Lender</b> — review AI risk, approve/reject, disburse
            </li>
            <li>
              <b className="text-ink">Admin</b> — users, roles, loan products, activity
            </li>
            <li>
              <b className="text-ink">Auditor</b> — verify ledgers, detect tampering
            </li>
          </ul>
          <p className="mt-3 text-xs text-ink/45">
            Enforced three times: page guards, API checks and on-chain role checks in the smart contract.
          </p>
        </Card>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-mist/60 pb-3 last:border-0 last:pb-0">
      <dt className="text-ink/50">{k}</dt>
      <dd className="text-right font-semibold text-ink">{v}</dd>
    </div>
  );
}

function WalletLink({ linked, onLinked }: { linked: string | null; onLinked: () => void }) {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function link() {
    if (!address) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await api.identity.walletMessage(address);
      const signature = await signMessageAsync({ message });
      await api.identity.linkWallet(address, signature);
      notification.success("Wallet linked — re-issue your credential to include it");
      onLinked();
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      title="Link a wallet (optional)"
      subtitle="Prove you control an Ethereum address by signing a message — no transaction, no gas."
    >
      {linked && (
        <p className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
          <BadgeCheck className="size-4" /> <span className="truncate font-mono text-xs">{linked}</span>
        </p>
      )}
      {error && (
        <div className="mb-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {isConnected ? (
        <button className="btn-main w-full" onClick={link} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Wallet className="size-4" />} Sign to link{" "}
          {shortHash(address, 4)}
        </button>
      ) : (
        <ConnectCTA className="w-full" />
      )}
    </Card>
  );
}
