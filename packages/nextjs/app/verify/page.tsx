import Logo from "@/components/Logo";
import VerifyCredential from "@/components/lend/VerifyCredential";

export const metadata = { title: "Verify a credential" };

export default function VerifyPage() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 -z-10 h-80 bg-[linear-gradient(135deg,#4f5bd5,#6a82fb_52%,#c6d3ff)]"
      />
      <div className="mx-auto max-w-3xl px-5 py-8">
        <div className="inline-flex rounded-2xl bg-white/85 px-3 py-2 backdrop-blur">
          <Logo />
        </div>
        <h1 className="mt-10 text-4xl font-black tracking-tight text-white">Verify a TrustLend credential</h1>
        <p className="mt-2 max-w-xl text-white/85">
          Paste a credential to check its signature, its issuer, and that its hash is recorded in the smart contract. No
          login needed.
        </p>
        <div className="mt-8">
          <VerifyCredential />
        </div>
      </div>
    </div>
  );
}
