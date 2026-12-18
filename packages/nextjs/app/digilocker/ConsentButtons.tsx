"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

export default function ConsentButtons() {
  const router = useRouter();
  const [busy, setBusy] = useState<"allow" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(allow: boolean) {
    setBusy(allow ? "allow" : "deny");
    setError(null);
    const res = await fetch("/api/kyc/locker/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allow }),
    });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? "Something went wrong.");
      setBusy(null);
      return;
    }
    router.push(`/onboarding?digilocker=${allow ? "allowed" : "denied"}`);
    router.refresh();
  }

  return (
    <>
      {error && <p className="mt-4 text-sm font-semibold text-red-600">{error}</p>}
      <div className="mt-6 grid grid-cols-2 gap-3">
        <button
          onClick={() => decide(false)}
          disabled={!!busy}
          className="rounded-xl py-3 text-sm font-bold text-[#1d3b8b] ring-1 ring-[#c9d1e3] hover:bg-[#f3f5f9]"
        >
          {busy === "deny" ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Deny"}
        </button>
        <button
          onClick={() => decide(true)}
          disabled={!!busy}
          className="rounded-xl bg-[#1d3b8b] py-3 text-sm font-bold text-white hover:bg-[#16306f]"
        >
          {busy === "allow" ? <Loader2 className="mx-auto size-4 animate-spin" /> : "Allow"}
        </button>
      </div>
    </>
  );
}
