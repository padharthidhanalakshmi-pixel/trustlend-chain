"use client";

import { useRef, useState } from "react";
import type { LoanBundle } from "./LoanDetail";
import { Card, Empty, ErrorNote, dateTime } from "./ui";
import { api } from "@/lib/api";
import { gatewayUrl } from "@/lib/utils";
import type { Role } from "@/types/app";
import { CheckCircle2, Copy, Download, FileText, HardDrive, Loader2, ShieldCheck, Upload, XCircle } from "lucide-react";
import { notification } from "~~/utils/scaffold-eth";

type Check = { match: boolean; bytes: number; ms: number; actual: string };

export default function Documents({ bundle, role, onDone }: { bundle: LoanBundle; role: Role; onDone: () => void }) {
  const { documents, loan } = bundle;
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [checks, setChecks] = useState<Record<string, Check | "busy" | string>>({});
  const [error, setError] = useState<string | null>(null);
  const canUpload = role === "borrower" || role === "lender";

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      await api.loans.upload(loan.id, file);
      notification.success("Pinned to IPFS and recorded in the ledger");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function verify(id: string) {
    setChecks(c => ({ ...c, [id]: "busy" }));
    try {
      const r = await api.documents.verify(id);
      setChecks(c => ({ ...c, [id]: r }));
    } catch (e) {
      setChecks(c => ({ ...c, [id]: e instanceof Error ? e.message : String(e) }));
    }
  }

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <HardDrive className="size-4 text-ocean" /> Documents on IPFS
        </span>
      }
      subtitle="Content-addressed: the CID is derived from the file bytes, and the SHA-256 is recorded in the ledger."
      action={
        canUpload && (
          <>
            <input
              ref={input}
              type="file"
              className="hidden"
              onChange={e => e.target.files?.[0] && upload(e.target.files[0])}
            />
            <button className="btn-line !py-2 text-xs" onClick={() => input.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />} Upload
              sample doc
            </button>
          </>
        )
      }
    >
      {error && (
        <div className="mb-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {documents.length ? (
        <ul className="space-y-3">
          {documents.map(d => {
            const c = checks[d.id];
            return (
              <li key={d.id} className="rounded-2xl p-3 ring-1 ring-mist">
                <div className="flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef0ff] text-ocean">
                    <FileText className="size-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{d.name}</p>
                    <p className="text-[11px] text-ink/45">
                      {d.kind === "agreement" ? "Loan agreement (auto-generated)" : "Supporting document"} ·{" "}
                      {dateTime(d.created_at)}
                    </p>
                    <button
                      className="mt-1 flex max-w-full items-center gap-1 font-mono text-[11px] text-ocean hover:underline"
                      onClick={() => {
                        navigator.clipboard.writeText(d.cid);
                        notification.success("CID copied");
                      }}
                    >
                      <span className="truncate">CID {d.cid}</span> <Copy className="size-3 shrink-0" />
                    </button>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    className="btn-line !px-3 !py-1.5 text-xs"
                    href={gatewayUrl(d.cid)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download className="size-3.5" /> Retrieve from IPFS
                  </a>
                  <button
                    className="btn-line !px-3 !py-1.5 text-xs"
                    onClick={() => verify(d.id)}
                    disabled={c === "busy"}
                  >
                    {c === "busy" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="size-3.5" />
                    )}{" "}
                    Verify integrity
                  </button>
                  {c && c !== "busy" && typeof c === "object" && (
                    <span
                      className={`flex items-center gap-1 text-xs font-bold ${c.match ? "text-emerald-600" : "text-red-600"}`}
                    >
                      {c.match ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
                      {c.match ? `SHA-256 matches (${(c.bytes / 1024).toFixed(1)} KB in ${c.ms} ms)` : "Hash mismatch!"}
                    </span>
                  )}
                  {typeof c === "string" && c !== "busy" && <span className="text-xs text-red-600">{c}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>
          {loan.status === "assessed"
            ? "The loan agreement is generated and pinned to IPFS when a lender approves."
            : "No documents yet."}
        </Empty>
      )}
      {canUpload && (
        <p className="mt-3 text-[11px] text-ink/40">
          Upload only sample/synthetic files — never real ID or bank documents.
        </p>
      )}
    </Card>
  );
}
