import { redirect } from "next/navigation";
import ConsentButtons from "./ConsentButtons";
import { consentSummary } from "@/server/locker";
import { getSession } from "@/server/roles";
import { FileText, IndianRupee, ShieldCheck } from "lucide-react";

export const metadata = { title: "DigiLocker (demo) · Allow access" };

/**
 * The DigiLocker (demo) consent screen. TrustLend's KYC redirects here, the customer allows or denies sharing,
 * and is sent back. It imitates the shape of a real consent flow; it is clearly labelled as a simulation.
 */
export default async function DigiLockerConsent() {
  const session = await getSession();
  if (!session) redirect("/login?next=/digilocker");
  if (session.profile.role !== "borrower") redirect("/dashboard");
  const s = await consentSummary(session.profile.id);
  if (!s.fetched) redirect("/onboarding");

  return (
    <main className="min-h-screen bg-[#f3f5f9] px-4 py-10 text-[#1b2333]">
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-[#1d3b8b] text-white">
            <ShieldCheck className="size-6" />
          </span>
          <div>
            <p className="text-lg font-bold leading-tight">DigiLocker (demo)</p>
            <p className="text-xs text-[#5b6578]">Simulated document issuer · not the government DigiLocker</p>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-[0_10px_40px_rgba(20,30,60,0.12)] ring-1 ring-[#e3e7ef]">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#5b6578]">Signed in as</p>
          <p className="mt-0.5 font-bold">{s.name}</p>

          <p className="mt-6 text-[15px] leading-relaxed">
            <b>TrustLend</b> <span className="text-[#5b6578]">(www.dhanadev.tech)</span> is requesting access to:
          </p>
          <ul className="mt-4 space-y-3">
            <li className="flex gap-3 rounded-xl bg-[#f3f5f9] p-3">
              <FileText className="mt-0.5 size-5 shrink-0 text-[#1d3b8b]" />
              <span>
                <b className="block text-sm">PAN card (demo)</b>
                <span className="font-mono text-xs text-[#5b6578]">{s.doc_number}</span>
              </span>
            </li>
            <li className="flex gap-3 rounded-xl bg-[#f3f5f9] p-3">
              <IndianRupee className="mt-0.5 size-5 shrink-0 text-[#1d3b8b]" />
              <span>
                <b className="block text-sm">Income &amp; credit record</b>
                <span className="text-xs text-[#5b6578]">Synthetic credit-bureau profile linked to this ID</span>
              </span>
            </li>
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-[#5b6578]">
            The documents are sent directly from the issuer to TrustLend, so they cannot be edited or swapped on the
            way. Access is valid for 30 minutes.
          </p>
          <ConsentButtons />
        </div>
        <p className="mt-6 text-center text-[11px] text-[#8a93a5]">
          Hackathon prototype · synthetic data only · no real identity documents
        </p>
      </div>
    </main>
  );
}
