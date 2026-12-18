"use client";

import { useConnectModal } from "@rainbow-me/rainbowkit";
import { Wallet } from "lucide-react";
import { useAccount } from "wagmi";
import { FaucetButton, RainbowKitCustomConnectButton } from "~~/components/scaffold-eth";
import { useTargetNetwork } from "~~/hooks/scaffold-eth";

/** Header wallet control: Scaffold-ETH's connect button (balance, address menu, network switch) + local faucet. */
export default function WalletButton() {
  const { targetNetwork } = useTargetNetwork();
  return (
    <div className="flex items-center gap-1">
      <RainbowKitCustomConnectButton />
      {targetNetwork.id === 31337 && <FaucetButton />}
    </div>
  );
}

/** A plain "Connect wallet" call-to-action in our button style. */
export function ConnectCTA({ className = "" }: { className?: string }) {
  const { openConnectModal } = useConnectModal();
  const { isConnected } = useAccount();
  if (isConnected) return null;
  return (
    <button onClick={openConnectModal} className={`btn-main ${className}`}>
      <Wallet className="size-4" /> Connect wallet
    </button>
  );
}
