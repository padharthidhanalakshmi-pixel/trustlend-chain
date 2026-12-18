import Logo from "./Logo";
import { CheckCircle2, ShieldCheck } from "lucide-react";

const POINTS = [
  "Google sign-in or email with one-time codes",
  "Your data private with row-level security",
  "Files pinned to IPFS, proofs on Ethereum",
];

export default function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      {/* form side */}
      <section className="relative flex flex-col px-6 py-8 sm:px-12">
        <div
          aria-hidden
          className="dot-bg pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_60%)]"
        />
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
      </section>

      {/* brand side */}
      <section className="relative hidden overflow-hidden bg-[linear-gradient(135deg,#4f5bd5,#6a82fb_52%,#c6d3ff)] p-12 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="dot-bg absolute inset-0 opacity-25" />
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-white/25 blur-[70px]" />
        <div aria-hidden className="absolute -bottom-32 -left-20 size-96 rounded-full bg-white/20 blur-[70px]" />

        <div className="relative ml-auto flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
          <ShieldCheck className="size-3.5" /> Secured by Supabase & Ethereum
        </div>

        <div className="relative">
          <h2 className="max-w-md text-4xl font-black leading-tight tracking-[-0.03em] text-white">
            Verifiable data, <span className="text-white/80">without the hassle.</span>
          </h2>
          <ul className="mt-8 space-y-3">
            {POINTS.map(p => (
              <li key={p} className="flex items-center gap-3 text-white/85">
                <CheckCircle2 className="size-5 text-white" /> {p}
              </li>
            ))}
          </ul>
        </div>

        {/* floating panel */}
        <div className="relative w-72 animate-float rounded-[22px] border border-white/40 bg-white/20 p-4 shadow-[0_20px_48px_rgb(20_28_100/0.2)] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-white text-ocean">
              <CheckCircle2 className="size-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-white">Record verified</p>
              <p className="font-mono text-xs text-white/80">block #7,412,906</p>
            </div>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div className="h-full w-4/5 rounded-full bg-white" />
          </div>
        </div>
      </section>
    </main>
  );
}
