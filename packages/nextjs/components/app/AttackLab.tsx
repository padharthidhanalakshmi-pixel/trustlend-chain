"use client";

import { useCallback, useEffect, useState } from "react";
import { ErrorNote } from "@/components/lend/ui";
import {
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  FileWarning,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";

type Target = {
  id: string;
  name: string;
  tampered: boolean;
  ref: string;
  amount: number;
  borrower: string;
  onchain: boolean;
};
type Check = { label: string; ok: boolean; detail: string };
type Verify = {
  untouched: boolean;
  checks: Check[];
  loan: { ref: string; amount: number };
  original: { cid: string; sha256: string; url: string };
  current: { cid: string; sha256: string; name: string; url: string };
  tampered: boolean;
};

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

/** Highlights the characters that differ between two fingerprints. */
function Diff({ a, b }: { a: string; b: string }) {
  return (
    <span className="break-all font-mono text-xs">
      {b.split("").map((c, i) => (
        <span key={i} className={c === a[i] ? "text-ink/45" : "font-bold text-red-400"}>
          {c}
        </span>
      ))}
    </span>
  );
}

export default function AttackLab() {
  const [targets, setTargets] = useState<Target[] | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [result, setResult] = useState<Verify | null>(null);
  const [busy, setBusy] = useState<"verify" | "attack" | "restore" | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    call<Target[]>("/api/admin/attack")
      .then(t => {
        setTargets(t);
        setSel(s => s ?? t.find(x => x.onchain)?.id ?? null);
      })
      .catch(e => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const target = targets?.find(t => t.id === sel) ?? null;

  async function run(kind: "verify" | "attack" | "restore") {
    if (!sel) return;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "attack") {
        const fd = new FormData();
        fd.append("file", file!);
        await call(`/api/admin/attack/${sel}`, { method: "POST", body: fd });
        setFile(null);
      }
      if (kind === "restore") await call(`/api/admin/attack/${sel}`, { method: "DELETE" });
      setResult(null);
      if (kind === "verify") setResult(await call<Verify>(`/api/admin/attack/${sel}`));
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      {/* targets */}
      <div className="panel space-y-3 p-4">
        <p className="text-xs font-bold uppercase tracking-wider text-ink/45">Loan agreements</p>
        {!targets && <div className="skeleton h-40" />}
        {targets?.length === 0 && <p className="text-sm text-ink/55">No approved loans yet. Approve one first.</p>}
        {targets?.map(t => (
          <button
            key={t.id}
            disabled={!t.onchain}
            onClick={() => {
              setSel(t.id);
              setResult(null);
              setFile(null);
            }}
            className={`w-full rounded-2xl p-3 text-left ring-1 transition disabled:opacity-40 ${t.id === sel ? "bg-ocean/10 ring-ocean" : "ring-mist hover:bg-paper"}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-navy">{t.ref}</span>
              {t.tampered && (
                <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-red-400">
                  attacked
                </span>
              )}
            </span>
            <span className="block text-xs text-ink/55">
              {t.borrower} · {inr(t.amount)}
            </span>
          </button>
        ))}
      </div>

      <div className="space-y-5">
        <div className="flex gap-3 rounded-2xl bg-amber-500/10 p-4 text-sm text-navy/85 ring-1 ring-amber-500/25">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-400" />
          <span>
            <b>Demonstration only.</b> This really replaces the agreement in the database (the original is kept so you
            can restore it). The smart contract on Sepolia is never touched — nobody can change it.
          </span>
        </div>

        {target && (
          <div className="panel space-y-5 p-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-ink/45">Target</p>
              <p className="mt-1 text-lg font-extrabold text-navy">
                Agreement {target.ref} · {inr(target.amount)} · {target.borrower}
              </p>
            </div>

            <Step n={1} title="Check the real document">
              <button className="btn-main !py-2.5" onClick={() => run("verify")} disabled={!!busy}>
                {busy === "verify" ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}{" "}
                Verify integrity
              </button>
            </Step>

            <Step n={2} title="Get a fake copy (amount ×10)">
              <a className="btn-line !py-2.5" href={`/api/admin/attack/${target.id}/fake`}>
                <Download className="size-4" /> Download fake agreement ({inr(target.amount * 10)})
              </a>
              <p className="mt-2 text-xs text-ink/50">
                Looks exactly like the real agreement — only the amount is different. Or use any file of your own.
              </p>
            </Step>

            <Step n={3} title="The attack: delete the record and upload my file">
              <div className="flex flex-wrap items-center gap-3">
                <label className="btn-line cursor-pointer !py-2.5">
                  <FileWarning className="size-4" /> {file ? file.name : "Choose the fake file"}
                  <input
                    type="file"
                    className="hidden"
                    accept="application/pdf,image/*"
                    onChange={e => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
                <button
                  className="btn !rounded-full border-0 bg-red-600 text-white hover:bg-red-700"
                  onClick={() => run("attack")}
                  disabled={!file || !!busy}
                >
                  {busy === "attack" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}{" "}
                  Replace document
                </button>
              </div>
              {target.tampered && (
                <p className="mt-2 text-xs font-semibold text-red-400">
                  The database now points to the attacker&apos;s file. Verify it again (step 1).
                </p>
              )}
            </Step>

            <Step n={4} title="Undo">
              <button className="btn-line !py-2.5" onClick={() => run("restore")} disabled={!target.tampered || !!busy}>
                {busy === "restore" ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}{" "}
                Restore original
              </button>
            </Step>

            {error && <ErrorNote>{error}</ErrorNote>}
          </div>
        )}

        {result && (
          <div
            className={`animate-fade-up space-y-4 rounded-[24px] p-6 ring-2 ${result.untouched ? "bg-emerald-500/10 ring-emerald-500/40" : "bg-red-500/10 ring-red-500/50"}`}
          >
            <div className="flex items-center gap-3">
              {result.untouched ? (
                <ShieldCheck className="size-9 text-emerald-400" />
              ) : (
                <ShieldAlert className="size-9 text-red-400" />
              )}
              <div>
                <p className="text-2xl font-extrabold text-navy">
                  {result.untouched ? "Untouched ✓" : "Tampered! This is not the original agreement"}
                </p>
                <p className="text-sm text-ink/60">
                  {result.untouched
                    ? "The file matches the original anchored in the smart contract."
                    : "The database was changed, but the blockchain still remembers the original."}
                </p>
              </div>
            </div>

            <ul className="space-y-2">
              {result.checks.map(c => (
                <li key={c.label} className="flex gap-2.5 text-sm">
                  <span
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${c.ok ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"}`}
                  >
                    {c.ok ? <Check className="size-3" /> : <X className="size-3" />}
                  </span>
                  <span>
                    <b className="text-navy">{c.label}</b>
                    <span className="block text-xs text-ink/55">{c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-paper p-4 ring-1 ring-mist">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  On the blockchain (original)
                </p>
                <p className="mt-2 text-[11px] text-ink/45">IPFS address</p>
                <p className="break-all font-mono text-xs text-navy">{result.original.cid}</p>
                <p className="mt-2 text-[11px] text-ink/45">Fingerprint (SHA-256)</p>
                <p className="break-all font-mono text-xs text-ink/70">{result.original.sha256}</p>
                <a
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-ocean"
                  href={result.original.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open original <ExternalLink className="size-3" />
                </a>
              </div>
              <div className={`rounded-2xl bg-paper p-4 ring-1 ${result.untouched ? "ring-mist" : "ring-red-500/50"}`}>
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${result.untouched ? "text-emerald-400" : "text-red-400"}`}
                >
                  In the database now
                </p>
                <p className="mt-2 text-[11px] text-ink/45">IPFS address</p>
                <p className="break-all font-mono text-xs text-navy">{result.current.cid}</p>
                <p className="mt-2 text-[11px] text-ink/45">Fingerprint (SHA-256)</p>
                <Diff a={result.original.sha256} b={result.current.sha256} />
                <a
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-ocean"
                  href={result.current.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open this file <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
            {!result.untouched && (
              <p className="text-sm text-navy/80">
                Red characters differ. Changing even one number in the file changes the whole fingerprint — and the
                original fingerprint is locked on Sepolia, so the swap is caught.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-4">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-paper text-xs font-black text-navy ring-1 ring-mist">
        {n}
      </span>
      <div className="flex-1">
        <p className="mb-2 text-sm font-bold text-navy">{title}</p>
        {children}
      </div>
    </div>
  );
}
