"use client";

import { useEffect, useState } from "react";
import { ErrorNote } from "./ui";
import { api } from "@/lib/api";
import { CheckCircle2, Loader2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";

type Result = Awaited<ReturnType<typeof api.identity.verify>>;

export default function VerifyCredential() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const saved = sessionStorage.getItem("trustlend:credential");
    if (saved) setText(saved);
  }, []);

  async function verify() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.identity.verify(JSON.parse(text)));
    } catch (e) {
      setError(e instanceof SyntaxError ? "That is not valid JSON." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function tamperName() {
    try {
      const c = JSON.parse(text);
      c.credentialSubject.role = c.credentialSubject.role === "lender" ? "admin" : "lender";
      setText(JSON.stringify(c, null, 2));
      setResult(null);
    } catch {
      setError("Paste a credential first.");
    }
  }

  return (
    <div className="panel p-6">
      <textarea
        className="field min-h-64 font-mono !text-xs"
        placeholder='{ "@context": [...], "type": ["VerifiableCredential", ...], ... }'
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-main" onClick={verify} disabled={busy || !text.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />} Verify
        </button>
        <button className="btn-line" onClick={tamperName} disabled={!text.trim()}>
          Try a forged copy (change the role)
        </button>
      </div>
      {error && (
        <div className="mt-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {result && (
        <div
          className={`mt-6 rounded-2xl p-5 ring-1 ${result.ok ? "bg-emerald-50 ring-emerald-200" : "bg-red-50 ring-red-200"}`}
        >
          <p
            className={`flex items-center gap-2 text-lg font-black ${result.ok ? "text-emerald-800" : "text-red-800"}`}
          >
            {result.ok ? <ShieldCheck className="size-5" /> : <ShieldAlert className="size-5" />}
            {result.ok ? "Credential is authentic" : "Credential failed verification"}
          </p>
          <ul className="mt-3 space-y-2">
            {result.checks.map(c => (
              <li key={c.label} className="flex items-start gap-2 text-sm">
                {c.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 size-4 text-red-600" />
                )}
                <span>
                  <b className="text-ink">{c.label}</b> <span className="text-ink/60">— {c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
