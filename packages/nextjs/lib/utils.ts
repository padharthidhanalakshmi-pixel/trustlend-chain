export const short = (s?: string, n = 4) => (s ? `${s.slice(0, n + 2)}…${s.slice(-n)}` : "");
export const gatewayUrl = (cid: string) => `https://${process.env.NEXT_PUBLIC_PINATA_GATEWAY}/ipfs/${cid}`;

const EXPLORER = process.env.NEXT_PUBLIC_TARGET_NETWORK === "sepolia" ? "https://sepolia.etherscan.io" : null;
export const explorerTxUrl = (hash: string) => (EXPLORER ? `${EXPLORER}/tx/${hash}` : null);
export const explorerAddressUrl = (addr: string) => (EXPLORER ? `${EXPLORER}/address/${addr}` : null);
