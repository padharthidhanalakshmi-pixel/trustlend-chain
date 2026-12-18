import Logo from "@/components/Logo";
import Scene3D from "@/components/Scene3D";
import VerifyCredential from "@/components/lend/VerifyCredential";

export const metadata = { title: "Verify a credential" };

export default function VerifyPage() {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <Scene3D calm />
      <div className="mx-auto max-w-3xl px-5 py-8">
        <div className="inline-flex rounded-2xl bg-surface/85 px-3 py-2 backdrop-blur">
          <Logo />
        </div>
        <h1 className="mt-10 text-4xl font-bold tracking-tight text-navy">
          Verify a <span className="gradient-text">TrustLend</span> credential
        </h1>
        <p className="mt-2 max-w-xl text-ink/55">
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
