"use client";

import { useBlockNumber } from "wagmi";
import { useTargetNetwork } from "~~/hooks/scaffold-eth";

export default function NetworkBadge() {
  const { targetNetwork } = useTargetNetwork();
  const { data: block, isError } = useBlockNumber({ watch: true, chainId: targetNetwork.id });
  return (
    <span className="hidden items-center gap-2 text-sm text-ink/50 lg:flex">
      <span className={`size-2 rounded-full ${isError ? "bg-red-500" : "animate-pulse-ring bg-emerald-500"}`} />
      {isError ? `${targetNetwork.name} unreachable` : `${targetNetwork.name}`}
      {block !== undefined && <span className="font-mono text-xs text-ink/35">#{block.toString()}</span>}
    </span>
  );
}
