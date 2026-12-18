import Link from "next/link";
import Logo from "@/components/Logo";
import Navbar from "@/components/Navbar";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";
import MODEL from "@/lib/model/credit_model.json";
import {
  ArrowRight,
  BadgeCheck,
  BrainCircuit,
  FileCode2,
  Fingerprint,
  Gavel,
  HardDrive,
  Landmark,
  Link2,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wallet,
} from "lucide-react";

const PILLARS = [
  {
    icon: Fingerprint,
    title: "Digital identity",
    text: "Role-based access for borrowers, lenders, admins and auditors, plus a signed verifiable credential anchored on-chain.",
  },
  {
    icon: BrainCircuit,
    title: "Explainable AI risk",
    text: `A model trained on ${MODEL.metrics.dataset.rows.toLocaleString()} synthetic applicants scores every request and shows exactly which factors moved the score.`,
  },
  {
    icon: FileCode2,
    title: "Smart-contract rules",
    text: "Approval, disbursement and repayment run through LoanManager.sol, so invalid actions are refused on-chain with a reason.",
  },
  {
    icon: Link2,
    title: "Tamper-evident ledger",
    text: "Every event is hash-linked and its hash is stored in the contract. Change one record and verification turns red.",
  },
  {
    icon: HardDrive,
    title: "Documents on IPFS",
    text: "Loan agreements are generated automatically, pinned to IPFS and referenced by CID, with integrity checks on retrieval.",
  },
  {
    icon: ShieldCheck,
    title: "Gasless & safe",
    text: "A platform relayer pays test gas. Users never need crypto, and the app holds only synthetic data.",
  },
];

const FLOW = [
  { icon: UserRound, title: "Register", text: "Verified email, a role and a signed demo identity." },
  {
    icon: BrainCircuit,
    title: "Apply & score",
    text: "Sample financials go in; the AI returns a risk category and the reasons behind it.",
  },
  { icon: Gavel, title: "Decide", text: "The lender approves or rejects with a reason, checked by the contract." },
  { icon: Wallet, title: "Disburse & repay", text: "The contract moves demo credits and tracks every EMI." },
  { icon: ScanSearch, title: "Audit", text: "Anyone authorised can recompute hashes and detect any edit." },
];

const ROLES = [
  { icon: UserRound, role: "Borrower", text: "Apply, see your AI score, repay and track status." },
  { icon: Landmark, role: "Lender", text: "Review explainable risk, decide and disburse." },
  { icon: Sparkles, role: "Admin", text: "Manage users, roles, loan products and activity." },
  { icon: ScanSearch, role: "Auditor", text: "Verify ledgers and prove nothing was altered." },
];

const STACK = ["Ethereum Sepolia", "Solidity", "scikit-learn", "IPFS · Pinata", "Supabase", "Next.js 16"];

export default function Home() {
  return (
    <div className="relative overflow-hidden">
      <Navbar />

      <section className="relative -mt-20 overflow-hidden bg-[linear-gradient(135deg,#4f5bd5,#6a82fb_52%,#c6d3ff)] px-5 pb-28 pt-40 sm:px-[7vw]">
        <div aria-hidden className="absolute -left-24 top-20 size-[360px] rounded-full bg-white/25 blur-[70px]" />
        <div aria-hidden className="absolute -bottom-24 -right-28 size-[420px] rounded-full bg-white/20 blur-[70px]" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <span className="inline-flex animate-fade-up items-center gap-2 rounded-full border border-white/25 bg-white/20 px-4 py-2.5 text-sm font-extrabold tracking-wide text-white">
              <ShieldCheck className="size-4" /> AI + blockchain smart lending
            </span>
            <h1 className="mt-6 max-w-3xl animate-fade-up text-5xl font-black leading-[1.04] tracking-[-0.04em] text-white [animation-delay:.1s] [text-shadow:0_14px_40px_rgb(18_20_60/0.22)] sm:text-7xl">
              Credit you can trust, records you can prove.
            </h1>
            <p className="mt-6 max-w-2xl animate-fade-up text-lg font-medium leading-relaxed text-white/90 [animation-delay:.2s] sm:text-xl">
              {APP_TAGLINE}
            </p>
            <div className="mt-9 flex animate-fade-up flex-wrap gap-3 [animation-delay:.3s]">
              <Link
                href="/signup"
                className="inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-7 font-extrabold text-ocean shadow-[0_16px_34px_rgb(10_20_80/0.2)] transition hover:-translate-y-0.5"
              >
                Get started <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/verify"
                className="inline-flex min-h-13 items-center rounded-full border border-white/25 bg-white/15 px-7 font-extrabold text-white transition hover:-translate-y-0.5 hover:bg-white/25"
              >
                Verify a credential
              </Link>
            </div>
            <div className="mt-8 flex animate-fade-up flex-wrap gap-2 [animation-delay:.4s]">
              {["Identity", "AI risk", "Smart contract", "Ledger", "IPFS"].map(t => (
                <span
                  key={t}
                  className="rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
          <HeroCard />
        </div>
      </section>

      <section id="stack" className="border-b border-mist bg-white/60 py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 text-sm font-semibold text-ink/40">
          <span className="text-xs uppercase tracking-widest text-ocean">Built on</span>
          {STACK.map(s => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </section>

      <section id="features" className="mx-auto max-w-6xl px-5 py-28">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-ocean">What {APP_NAME} does</p>
          <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-ink">
            Five technologies, one trustworthy loan
          </h2>
          <p className="mt-4 text-ink/60">
            Each step of the loan is checked by code, scored by a model and recorded so it can be proven later.
          </p>
        </div>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map(({ icon: Icon, title, text }) => (
            <div
              key={title}
              className="panel group !rounded-[26px] p-7 transition duration-200 hover:-translate-y-1.5 hover:border-ocean/30 hover:shadow-[0_22px_60px_rgb(79_91_213/0.16)]"
            >
              <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-ocean to-steel text-white shadow-[0_8px_20px_rgb(79_91_213/0.3)]">
                <Icon className="size-5" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-ink">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink/55">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="how" className="bg-white/60 py-28">
        <div className="mx-auto max-w-6xl px-5">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-bold uppercase tracking-widest text-ocean">How it works</p>
            <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-ink">From application to repayment</h2>
          </div>
          <div className="relative mt-16 grid gap-8 md:grid-cols-5">
            <div
              aria-hidden
              className="absolute left-[10%] right-[10%] top-7 hidden h-px bg-gradient-to-r from-transparent via-ocean/40 to-transparent md:block"
            />
            {FLOW.map(({ icon: Icon, title, text }, i) => (
              <div key={title} className="relative text-center">
                <span className="relative mx-auto grid size-14 place-items-center rounded-2xl bg-white text-ocean shadow-[0_12px_32px_rgb(79_91_213/0.14)] ring-1 ring-mist">
                  <Icon className="size-6" />
                  <span className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-gradient-to-br from-ocean to-steel text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                </span>
                <h3 className="mt-6 text-lg font-bold text-ink">{title}</h3>
                <p className="mx-auto mt-2 max-w-[13rem] text-sm text-ink/55">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="roles" className="mx-auto max-w-6xl px-5 py-28">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-bold uppercase tracking-widest text-ocean">For everyone in the loan</p>
          <h2 className="mt-3 text-4xl font-extrabold tracking-tight text-ink">Four roles, one shared truth</h2>
        </div>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ROLES.map(({ icon: Icon, role, text }) => (
            <div key={role} className="panel !rounded-[26px] p-6">
              <span className="grid size-11 place-items-center rounded-xl bg-[#eef0ff] text-ocean">
                <Icon className="size-5" />
              </span>
              <p className="mt-4 text-xs font-bold uppercase tracking-wider text-ocean/80">For {role.toLowerCase()}s</p>
              <h3 className="mt-1 text-lg font-bold text-ink">{role}</h3>
              <p className="mt-2 text-sm text-ink/55">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-28">
        <div className="relative overflow-hidden rounded-[32px] bg-[linear-gradient(135deg,#4f5bd5,#6a82fb)] px-8 py-16 text-center shadow-[0_30px_70px_rgb(20_28_100/0.24)]">
          <div aria-hidden className="absolute -right-20 -top-20 size-72 rounded-full bg-white/25 blur-[70px]" />
          <h2 className="relative text-4xl font-extrabold tracking-tight text-white">
            See a loan you can audit end to end
          </h2>
          <p className="relative mx-auto mt-4 max-w-lg text-white/85">
            Create a demo account, apply with sample data, and watch every step land on-chain.
          </p>
          <Link
            href="/signup"
            className="relative mt-8 inline-flex min-h-13 items-center gap-2 rounded-full bg-white px-7 font-extrabold text-ocean shadow-[0_16px_34px_rgb(10_20_80/0.2)] transition hover:-translate-y-0.5"
          >
            Start free <ArrowRight className="size-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-mist bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-ink/45">
          <Logo />
          <p>
            © {new Date().getFullYear()} {APP_NAME} · A demonstration on test networks with synthetic data — not a real
            lender.
          </p>
        </div>
      </footer>
    </div>
  );
}

const HERO_ROWS = [
  { icon: BrainCircuit, label: "AI risk: Low · 842", status: "Scored", tone: "bg-[#eef0ff] text-ocean" },
  { icon: FileCode2, label: "Contract: approved", status: "On-chain", tone: "bg-[#eef0ff] text-ocean" },
  { icon: HardDrive, label: "Agreement pinned", status: "IPFS", tone: "bg-[#eef0ff] text-ocean" },
  { icon: BadgeCheck, label: "Ledger verified", status: "Intact", tone: "bg-emerald-50 text-emerald-700" },
];

function HeroCard() {
  return (
    <div className="w-full max-w-md animate-fade-up justify-self-start rounded-[30px] border border-white/50 bg-white/85 p-6 shadow-[0_30px_70px_rgb(20_28_100/0.24)] backdrop-blur-xl [animation-delay:.35s] lg:justify-self-end">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-ocean/30" />
          <span className="size-2.5 rounded-full bg-ocean/50" />
          <span className="size-2.5 rounded-full bg-ocean" />
        </div>
        <span className="font-mono text-xs font-bold text-ocean">TL-8F2A1C</span>
      </div>
      <p className="mt-5 text-lg font-extrabold text-ink">₹1,50,000 · 24 months</p>
      <p className="mt-1 text-sm text-[#6e6a86]">Every step checked, scored and recorded.</p>
      <div className="mt-5 space-y-3">
        {HERO_ROWS.map(({ icon: Icon, label, status, tone }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-2xl border border-ocean/10 bg-white p-3.5 shadow-[0_4px_14px_rgb(79_91_213/0.1)]"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-ocean to-steel text-white">
              <Icon className="size-5" />
            </span>
            <span className="flex-1 text-sm font-bold text-ink">{label}</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tone}`}>{status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
