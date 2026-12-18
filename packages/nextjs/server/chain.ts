import { LOAN_MANAGER_ABI } from "@/lib/contracts/loanManagerAbi";
import "server-only";
import {
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  type Hex,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  keccak256,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat, sepolia } from "viem/chains";
import deployedContracts from "~~/contracts/deployedContracts";

export const CHAIN = process.env.NEXT_PUBLIC_TARGET_NETWORK === "sepolia" ? sepolia : hardhat;

const rpcUrl = () =>
  CHAIN.id === sepolia.id
    ? `https://eth-sepolia.g.alchemy.com/v2/${process.env.NEXT_PUBLIC_ALCHEMY_API_KEY}`
    : "http://127.0.0.1:8545";

export const publicClient = createPublicClient({ chain: CHAIN, transport: http(rpcUrl()) });

export function contractAddress(): Address {
  const entry = (deployedContracts as Record<number, Record<string, { address: Address }>>)[CHAIN.id]?.LoanManager;
  if (!entry) throw new Error(`LoanManager is not deployed on ${CHAIN.name}. Run yarn deploy.`);
  return entry.address;
}

function relayer() {
  const key = process.env.RELAYER_PRIVATE_KEY as Hex | undefined;
  if (!key) throw new Error("RELAYER_PRIVATE_KEY is not set");
  return privateKeyToAccount(key);
}
export const relayerAddress = () => relayer().address;

/** bytes32 on-chain id for a platform user — a hash, so no personal data reaches the chain. */
export const partyId = (userId: string) => keccak256(toHex(`trustlend:party:${userId}`));

export const explorerTx = (hash: string) =>
  CHAIN.id === sepolia.id ? `https://sepolia.etherscan.io/tx/${hash}` : null;
export const explorerAddress = (addr: string) =>
  CHAIN.id === sepolia.id ? `https://sepolia.etherscan.io/address/${addr}` : null;

export const ROLE_ENUM = { borrower: 1, lender: 2, admin: 3, auditor: 4 } as const;
export const RISK_ENUM = { Low: 0, Medium: 1, High: 2 } as const;
export const STATUS_NAMES = ["None", "Applied", "Assessed", "Approved", "Rejected", "Disbursed", "Closed"];

type Fn =
  | "registerParty"
  | "mintCredits"
  | "issueCredential"
  | "revokeCredential"
  | "applyLoan"
  | "recordRisk"
  | "approveLoan"
  | "rejectLoan"
  | "storeAgreement"
  | "disburse"
  | "repay"
  | "recordDocument";

export class ContractRevert extends Error {
  constructor(
    public errorName: string,
    public errorArgs: readonly unknown[],
    message: string,
  ) {
    super(message);
  }
}

const FRIENDLY: Record<string, (args: readonly unknown[]) => string> = {
  WrongRole: a => `This party has role ${roleName(a[2])}, but the contract requires ${roleName(a[1])}.`,
  WrongStatus: a => `Loan is "${STATUS_NAMES[Number(a[2])]}" but this action needs "${STATUS_NAMES[Number(a[1])]}".`,
  InvalidAmount: () => "Amount must be greater than zero.",
  InvalidTenure: () => "Tenure must be between 1 and 120 months.",
  UnknownLoan: () => "This loan does not exist on-chain.",
  RiskPolicyViolation: a =>
    `Risk policy: High-risk loans are capped at ${Number(a[1]).toLocaleString("en-IN")} — requested ${Number(a[0]).toLocaleString("en-IN")}.`,
  AgreementMissing: () => "The loan agreement must be stored on IPFS before disbursement.",
  InsufficientBalance: a =>
    `Insufficient demo credits: balance ${Number(a[1]).toLocaleString("en-IN")}, required ${Number(a[2]).toLocaleString("en-IN")}.`,
  ExceedsOutstanding: a =>
    `Payment of ${Number(a[0]).toLocaleString("en-IN")} exceeds the outstanding ${Number(a[1]).toLocaleString("en-IN")}.`,
  NotTheLender: () => "Only the lender who approved this loan can disburse it.",
  NotOperator: () => "Only the platform operator can call this function.",
};
const roleName = (v: unknown) => ["None", "Borrower", "Lender", "Admin", "Auditor"][Number(v)] ?? String(v);

function asRevert(e: unknown): ContractRevert | null {
  if (!(e instanceof BaseError)) return null;
  const r = e.walk(x => x instanceof ContractFunctionRevertedError);
  if (r instanceof ContractFunctionRevertedError) {
    const name = r.data?.errorName ?? "Reverted";
    const args = r.data?.args ?? [];
    return new ContractRevert(name, args, FRIENDLY[name]?.(args) ?? r.shortMessage);
  }
  return null;
}

/** Dry-runs a call against current chain state. Throws ContractRevert with a readable reason if it would fail. */
export async function simulate(fn: Fn, args: readonly unknown[]) {
  try {
    await publicClient.simulateContract({
      address: contractAddress(),
      abi: LOAN_MANAGER_ABI,
      functionName: fn,
      args: args as never,
      account: relayer(),
    });
  } catch (e) {
    throw asRevert(e) ?? e;
  }
}

// Serialise relayer transactions inside one server instance so nonces never collide.
let queue: Promise<unknown> = Promise.resolve();

/** Sends a transaction from the relayer and waits for it to be mined. */
export function send(fn: Fn, args: readonly unknown[], onHash?: (hash: Hex) => Promise<void> | void) {
  const run = async () => {
    const account = relayer();
    const wallet = createWalletClient({ account, chain: CHAIN, transport: http(rpcUrl()) });
    let hash: Hex;
    try {
      const { request } = await publicClient.simulateContract({
        address: contractAddress(),
        abi: LOAN_MANAGER_ABI,
        functionName: fn,
        args: args as never,
        account,
      });
      hash = await wallet.writeContract(request);
    } catch (e) {
      throw asRevert(e) ?? e;
    }
    await onHash?.(hash);
    const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 90_000 });
    if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted`);
    return { hash, receipt };
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}

/**
 * Like `send`, but resolves as soon as the transaction is broadcast (hash known) instead of when it is mined.
 * It still holds its place in the relayer queue until mined, so a transaction queued after it
 * (e.g. the repayment that spends these credits) is only sent once this one is confirmed.
 */
export function sendFast(fn: Fn, args: readonly unknown[]) {
  return new Promise<Hex>((resolve, reject) => {
    send(fn, args, hash => resolve(hash)).catch(reject);
  });
}

export function loanIdFromReceipt(receipt: Awaited<ReturnType<typeof send>>["receipt"]): number | null {
  for (const log of receipt.logs) {
    try {
      const ev = decodeEventLog({ abi: LOAN_MANAGER_ABI, data: log.data, topics: log.topics });
      if (ev.eventName === "LoanApplied") return Number(ev.args.loanId);
    } catch {
      // not ours
    }
  }
  return null;
}

export async function readLoan(chainLoanId: number) {
  const [loan, hashes] = await Promise.all([
    publicClient.readContract({
      address: contractAddress(),
      abi: LOAN_MANAGER_ABI,
      functionName: "getLoan",
      args: [BigInt(chainLoanId)],
    }),
    publicClient.readContract({
      address: contractAddress(),
      abi: LOAN_MANAGER_ABI,
      functionName: "getEventHashes",
      args: [BigInt(chainLoanId)],
    }),
  ]);
  return { loan, hashes: hashes as readonly Hex[] };
}

export async function readParty(id: Hex) {
  const read = <T>(functionName: "roleOf" | "balanceOf" | "credentialHash" | "credentialRevoked") =>
    publicClient.readContract({
      address: contractAddress(),
      abi: LOAN_MANAGER_ABI,
      functionName,
      args: [id],
    }) as Promise<T>;
  const [role, balance, credentialHash, revoked] = await Promise.all([
    read<number>("roleOf"),
    read<bigint>("balanceOf"),
    read<Hex>("credentialHash"),
    read<boolean>("credentialRevoked"),
  ]);
  return { role: Number(role), balance: Number(balance), credentialHash, revoked };
}

export async function relayerBalance() {
  const wei = await publicClient.getBalance({ address: relayerAddress() });
  return Number(wei) / 1e18;
}
