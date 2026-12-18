"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PanelSkeleton } from "./Loaders";
import { Empty, ErrorNote, dateTime, shortHash } from "@/components/lend/ui";
import { api } from "@/lib/api";
import { gatewayUrl } from "@/lib/utils";
import type { DocumentItem } from "@/server/documents";
import {
  CheckCircle2,
  ExternalLink,
  FileSignature,
  FileText,
  Fingerprint,
  Loader2,
  Network,
  ShieldCheck,
  XCircle,
} from "lucide-react";

const KIND = {
  agreement: { label: "Loan agreement", icon: FileSignature, tone: "bg-ocean/10 text-ocean" },
  supporting: { label: "Supporting document", icon: FileText, tone: "bg-sky-50 text-sky-700" },
  kyc: { label: "KYC document", icon: Fingerprint, tone: "bg-emerald-50 text-emerald-700" },
} as const;

type Check = { state: "busy" } | { state: "done"; match: boolean; ms: number } | { state: "error"; message: string };

const STEPS = [
  {
    icon: FileText,
    title: "1 · You upload a file",
    text: "A PDF agreement, a KYC document or a supporting file.",
  },
  {
    icon: Network,
    title: "2 · It is pinned to IPFS",
    text: "IPFS is a peer-to-peer storage network. A file is found by what it contains, not by which server holds it.",
  },
  {
    icon: Fingerprint,
    title: "3 · It gets a CID",
    text: "The Content ID is a fingerprint of the file's bytes. Change one byte and the CID changes.",
  },
  {
    icon: ShieldCheck,
    title: "4 · Anyone can verify it",
    text: "We fetch the file back by its CID and compare its SHA-256 hash with the one recorded at upload and on the ledger.",
  },
];

export default function DocumentVault() {
  const [docs, setDocs] = useState<DocumentItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, Check>>({});

  const load = useCallback(
    () =>
      api.documents
        .list()
        .then(setDocs)
        .catch(e => setError(e instanceof Error ? e.message : String(e))),
    [],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  async function verify(id: string) {
    setChecks(c => ({ ...c, [id]: { state: "busy" } }));
    try {
      const r = await api.documents.verify(id);
      setChecks(c => ({ ...c, [id]: { state: "done", match: r.match, ms: r.ms } }));
    } catch (e) {
      setChecks(c => ({ ...c, [id]: { state: "error", message: e instanceof Error ? e.message : String(e) } }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="panel space-y-4 p-6">
        <div>
          <p className="text-lg font-extrabold text-navy">What is a document on IPFS?</p>
          <p className="mt-1 text-sm text-ink/55">
            Normal websites keep files on their own server, and the file can be quietly swapped or edited. TrustLend
            stores every document on <b>IPFS</b> (InterPlanetary File System) instead. The file&apos;s address is its
            fingerprint, so nobody (not even TrustLend) can change a document without everyone being able to tell.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          {STEPS.map(s => (
            <div key={s.title} className="rounded-2xl bg-paper p-4">
              <s.icon className="size-5 text-ocean" />
              <p className="mt-2 text-sm font-bold text-navy">{s.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink/55">{s.text}</p>
            </div>
          ))}
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!docs && !error ? (
        <PanelSkeleton rows={4} />
      ) : docs && docs.length === 0 ? (
        <Empty>No documents yet. Your loan agreement appears here once a lender approves a loan.</Empty>
      ) : (
        <div className="panel divide-y divide-mist">
          {docs?.map(d => {
            const k = KIND[d.kind] ?? KIND.supporting;
            const c = checks[d.id];
            return (
              <div key={d.id} className="flex flex-wrap items-center gap-4 p-4">
                <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${k.tone}`}>
                  <k.icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-navy">{d.name}</p>
                  <p className="text-xs text-ink/50">
                    {k.label}
                    {d.loan && (
                      <>
                        {" · "}
                        <Link href={`/loans/${d.loan_id}`} className="font-semibold text-ocean hover:underline">
                          {d.loan.ref}
                        </Link>
                      </>
                    )}
                    {d.owner_name && ` · ${d.owner_name}`} · {dateTime(d.created_at)}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-ink/45" title={d.cid}>
                    CID {shortHash(d.cid, 10)} · SHA-256 {shortHash(d.sha256, 8)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {c?.state === "done" &&
                    (c.match ? (
                      <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                        <CheckCircle2 className="size-4" /> Untouched · {c.ms} ms
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-bold text-rose-600">
                        <XCircle className="size-4" /> Hash mismatch
                      </span>
                    ))}
                  {c?.state === "error" && <span className="text-xs text-rose-600">{c.message}</span>}
                  <button
                    className="btn-line !py-1.5 text-xs"
                    disabled={c?.state === "busy"}
                    onClick={() => verify(d.id)}
                  >
                    {c?.state === "busy" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}
                    Verify
                  </button>
                  <a className="btn-line !py-1.5 text-xs" href={gatewayUrl(d.cid)} target="_blank" rel="noreferrer">
                    Open <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
