import Link from "next/link";
import Logo from "@/components/Logo";
import Scene3D from "@/components/Scene3D";
import { Chapter, Count, Rail, StoryDrop, StoryLedger, StoryRisk } from "@/components/landing/Story";
import { createClient } from "@/server/supabase";
import { createAdminClient } from "@/server/supabaseAdmin";

async function stats() {
  try {
    const db = createAdminClient();
    const count = async (t: string) => (await db.from(t).select("*", { count: "exact", head: true })).count ?? 0;
    const [events, loans, docs] = await Promise.all([count("ledger_events"), count("loans"), count("documents")]);
    return { events, loans, docs };
  } catch {
    return { events: 0, loans: 0, docs: 0 };
  }
}

const MARQUEE = [
  "Identity",
  "verified",
  "AI",
  "explained",
  "Contracts",
  "enforced",
  "Ledger",
  "honest",
  "Documents",
  "permanent",
];

export default async function Landing() {
  const supabase = await createClient();
  // getClaims checks the token locally (no Supabase Auth round trip) — this page sits behind the login dialog too.
  const [{ data }, s] = await Promise.all([supabase.auth.getClaims(), stats()]);
  const user = data?.claims?.sub ? data.claims : null;
  const appHref = user ? "/dashboard" : "/login";

  return (
    <div className="relative overflow-x-hidden font-light">
      <Scene3D story />
      <header className="fixed inset-x-0 top-0 z-50 flex items-center justify-between px-[5vw] py-7 mix-blend-difference">
        <Logo />
        <Link
          href={appHref}
          className="border-b border-current pb-[3px] text-[13px] uppercase tracking-[0.14em] text-ink"
        >
          {user ? "Open the app" : "Sign in"}
        </Link>
      </header>
      <Rail count={7} />

      <main className="relative">
        <Chapter>
          <div className="kicker">A lending story · Sepolia testnet</div>
          <h1 className="text-[clamp(56px,8.4vw,128px)] leading-[0.95] text-navy">
            Every loan begins with a <em>person.</em>
          </h1>
          <p className="story-p">
            Meet <b>Priya</b>. She runs a small tailoring shop and needs ₹3,00,000 for two new machines. Scroll to
            follow her loan — every step of it, provable.
          </p>
          <div className="mt-11 flex flex-wrap items-center gap-4">
            <a href="#ai" className="go">
              Follow Priya&apos;s loan
            </a>
            <a href="#ledger" className="story-link">
              I&apos;m an auditor →
            </a>
          </div>
        </Chapter>

        <Chapter>
          <div className="kicker">01 — Identity</div>
          <h2 className="text-[clamp(44px,6vw,88px)] leading-[0.95] text-navy">
            We know it&apos;s her. <em>Without</em> her Aadhaar.
          </h2>
          <p className="story-p">
            Priya verifies with a <b>synthetic demo PAN</b> — real Aadhaar and PAN numbers are refused. An admin reviews
            her document, and the platform issues a <b>signed credential</b> whose hash is anchored on Ethereum.
          </p>
          <div className="mt-10 border-l border-ocean pl-5 font-mono text-[13px] leading-8 text-[#a89886]">
            did:trustlend:priya-7f3a
            <br />
            role &nbsp;&nbsp;&nbsp;&nbsp;borrower · KYC reviewed
            <br />
            proof &nbsp;&nbsp;secp256k1 signature <b className="font-normal text-glow">✓ valid</b>
            <br />
            anchor &nbsp;LoanManager · Sepolia
          </div>
        </Chapter>

        <Chapter id="ai">
          <div className="kicker">02 — The model reads her story</div>
          <h2 className="text-[clamp(44px,6vw,88px)] leading-[0.95] text-navy">
            Not a number. A <em>reason.</em>
          </h2>
          <StoryRisk />
        </Chapter>

        <Chapter>
          <div className="kicker">03 — Decision & smart contract</div>
          <h2 className="text-[clamp(44px,6vw,88px)] leading-[0.95] text-navy">
            A yes, written in <em>code.</em>
          </h2>
          <p className="story-p">
            The lender approves with a reason. A smart contract then releases the (simulated) funds and accepts her
            repayments — and it <b>refuses</b> anything that breaks the rules, with the reason recorded.
          </p>
          <div className="mt-9 flex flex-wrap gap-2.5">
            <span className="pill" style={{ ["--c" as string]: "#9cc5a1" }}>
              approveLoan() ✓
            </span>
            <span className="pill" style={{ ["--c" as string]: "#9cc5a1" }}>
              disburse(₹3,00,000) ✓
            </span>
            <span className="pill" style={{ ["--c" as string]: "#9cc5a1" }}>
              repay(₹14,200) ✓
            </span>
            <span className="pill" style={{ ["--c" as string]: "#e07a6a" }}>
              repay(₹9,99,999) ✗ more than owed
            </span>
          </div>
        </Chapter>

        <Chapter id="ledger">
          <div className="kicker">04 — The ledger</div>
          <h2 className="text-[clamp(44px,6vw,88px)] leading-[0.95] text-navy">
            A history that <em>tells on itself.</em>
          </h2>
          <p className="story-p">
            Each event is sealed with the hash of the one before, and the seal is stored in the smart contract. Try
            quietly changing the approved amount.
          </p>
          <StoryLedger />
        </Chapter>

        <Chapter>
          <div className="kicker">05 — The agreement</div>
          <h2 className="text-[clamp(44px,6vw,88px)] leading-[0.95] text-navy">
            Her paper, <em>everywhere</em> and nowhere.
          </h2>
          <p className="story-p">
            The loan agreement is generated as a PDF and pinned to <b>IPFS</b>. It&apos;s found by its content — change
            one comma and its address changes.
          </p>
          <StoryDrop />
        </Chapter>

        <Chapter>
          <div className="kicker">Priya got her machines</div>
          <h1 className="text-[clamp(56px,8.4vw,128px)] leading-[0.95] text-navy">
            Trust you can <em>verify.</em>
          </h1>
          <p className="story-p">
            Borrowers, lenders, admins and auditors — each with their own door into the same honest record. So far:{" "}
            <b>
              <Count to={s.events} />
            </b>{" "}
            ledger events,{" "}
            <b>
              <Count to={s.loans} />
            </b>{" "}
            loans and{" "}
            <b>
              <Count to={s.docs} />
            </b>{" "}
            documents on IPFS.
          </p>
          <div className="mt-9 flex flex-wrap gap-2.5">
            <span className="pill">Borrower</span>
            <span className="pill" style={{ ["--c" as string]: "#e07a6a" }}>
              Lender
            </span>
            <span className="pill" style={{ ["--c" as string]: "#9cc5a1" }}>
              Admin
            </span>
            <span className="pill" style={{ ["--c" as string]: "#ffd39a" }}>
              Auditor
            </span>
          </div>
          <div className="mt-11 flex flex-wrap items-center gap-4">
            <Link href={user ? "/dashboard" : "/signup"} className="go">
              {user ? "Open the app" : "Open an account"}
            </Link>
            {!user && (
              <Link href="/login" className="story-link">
                I already have one →
              </Link>
            )}
          </div>
        </Chapter>
      </main>

      <div className="relative overflow-hidden border-y border-mist bg-space/60 py-6">
        <div className="flex w-max animate-[marquee_28s_linear_infinite] gap-14 whitespace-nowrap font-serif text-[42px] text-[#5e5248]">
          {[0, 1].map(k => (
            <span key={k} className="flex gap-14">
              {[0, 1, 2].flatMap(r =>
                MARQUEE.map((w, i) => (
                  <span key={`${r}${i}`} className={i % 2 ? "italic text-ocean" : ""}>
                    {w}
                    {i % 2 ? " ·" : ""}
                  </span>
                )),
              )}
            </span>
          ))}
        </div>
      </div>
      <footer className="relative flex flex-wrap justify-between gap-3 px-[5vw] py-10 text-xs tracking-[0.05em] text-[#5e5248]">
        <span>© {new Date().getFullYear()} TrustLend · Hackathon prototype</span>
        <span>All people, money and identities here are simulated.</span>
      </footer>
    </div>
  );
}
