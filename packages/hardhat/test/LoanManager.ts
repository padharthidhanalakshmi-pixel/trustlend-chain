import { expect } from "chai";
import { network } from "hardhat";
import type { Abi_LoanManager } from "../generated/abis/LoanManager.js";
import { loadAndExecuteDeploymentsFromFiles } from "../rocketh/environment.js";

const { provider, networkHelpers, ethers } = await network.create();

const id = (s: string) => ethers.keccak256(ethers.toUtf8Bytes(s));
const BORROWER = id("borrower-1");
const LENDER = id("lender-1");
const OTHER_LENDER = id("lender-2");
const H = (n: number) => id(`event-${n}`);
const Role = { Borrower: 1, Lender: 2 };
const Risk = { Low: 0, Medium: 1, High: 2 };
const Status = { Applied: 1, Assessed: 2, Approved: 3, Rejected: 4, Disbursed: 5, Closed: 6 };

async function deployFixture() {
  const env = await loadAndExecuteDeploymentsFromFiles({ provider });
  const { address, abi } = env.get<Abi_LoanManager>("LoanManager");
  const lm = await ethers.getContractAt(abi, address);
  await lm.registerParty(BORROWER, Role.Borrower);
  await lm.registerParty(LENDER, Role.Lender);
  await lm.registerParty(OTHER_LENDER, Role.Lender);
  await lm.mintCredits(LENDER, 1_000_000);
  return { lm };
}

/** Applies + assesses a loan and returns its id. */
async function assessedLoan(lm: Awaited<ReturnType<typeof deployFixture>>["lm"], principal = 100_000, risk = Risk.Low) {
  await lm.applyLoan(BORROWER, principal, 12, H(1));
  const loanId = await lm.loanCount();
  await lm.recordRisk(loanId, 780, risk, H(2));
  return loanId;
}

describe("LoanManager — happy path", function () {
  it("runs apply → assess → approve → agreement → disburse → repay → close", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const loanId = await assessedLoan(lm);

    await expect(lm.approveLoan(loanId, LENDER, 1200, H(3))).to.emit(lm, "LoanDecision");
    let loan = await lm.getLoan(loanId);
    expect(loan.totalDue).to.equal(112_000n); // 100k + 12% for 12 months
    expect(loan.status).to.equal(BigInt(Status.Approved));

    await expect(lm.storeAgreement(loanId, "bafyAgreementCid", H(4))).to.emit(lm, "AgreementStored");
    await expect(lm.disburse(loanId, LENDER, H(5)))
      .to.emit(lm, "LoanDisbursed")
      .withArgs(loanId, 100_000n);
    expect(await lm.balanceOf(BORROWER)).to.equal(100_000n);

    await lm.mintCredits(BORROWER, 12_000); // borrower "earns" the interest
    await expect(lm.repay(loanId, 9_334, H(6))).to.emit(lm, "LoanRepaid");
    expect(await lm.outstanding(loanId)).to.equal(112_000n - 9_334n);

    await expect(lm.repay(loanId, 112_000 - 9_334, H(7))).to.emit(lm, "LoanClosed");
    loan = await lm.getLoan(loanId);
    expect(loan.status).to.equal(BigInt(Status.Closed));
    expect(await lm.balanceOf(LENDER)).to.equal(1_012_000n);
  });

  it("chains every event hash into the on-chain ledger head", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const loanId = await assessedLoan(lm);
    const hashes = await lm.getEventHashes(loanId);
    expect(hashes).to.deep.equal([H(1), H(2)]);

    let head = ethers.ZeroHash;
    for (const h of hashes) head = ethers.keccak256(ethers.concat([head, h]));
    expect((await lm.getLoan(loanId)).ledgerHead).to.equal(head);
  });

  it("issues and revokes an identity credential hash", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    await expect(lm.issueCredential(BORROWER, H(9))).to.emit(lm, "CredentialIssued");
    expect(await lm.credentialHash(BORROWER)).to.equal(H(9));
    await lm.revokeCredential(BORROWER);
    expect(await lm.credentialRevoked(BORROWER)).to.equal(true);
  });
});

describe("LoanManager — invalid / failed conditions", function () {
  it("rejects an application from a party that is not a borrower", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    await expect(lm.applyLoan(LENDER, 1000, 12, H(1))).to.be.revertedWithCustomError(lm, "WrongRole");
  });

  it("rejects zero amount and invalid tenure", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    await expect(lm.applyLoan(BORROWER, 0, 12, H(1))).to.be.revertedWithCustomError(lm, "InvalidAmount");
    await expect(lm.applyLoan(BORROWER, 1000, 0, H(1))).to.be.revertedWithCustomError(lm, "InvalidTenure");
  });

  it("blocks approval by a non-lender and before risk assessment", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    await lm.applyLoan(BORROWER, 1000, 12, H(1));
    await expect(lm.approveLoan(1, LENDER, 1000, H(2))).to.be.revertedWithCustomError(lm, "WrongStatus");
    await lm.recordRisk(1, 700, Risk.Low, H(2));
    await expect(lm.approveLoan(1, BORROWER, 1000, H(3))).to.be.revertedWithCustomError(lm, "WrongRole");
  });

  it("enforces the high-risk policy cap", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const loanId = await assessedLoan(lm, 80_000, Risk.High);
    await expect(lm.approveLoan(loanId, LENDER, 1800, H(3))).to.be.revertedWithCustomError(lm, "RiskPolicyViolation");
  });

  it("refuses disbursement before approval, without agreement, by another lender, or when underfunded", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const loanId = await assessedLoan(lm, 2_000_000);
    await expect(lm.disburse(loanId, LENDER, H(3))).to.be.revertedWithCustomError(lm, "WrongStatus");

    await lm.approveLoan(loanId, LENDER, 1000, H(3));
    await expect(lm.disburse(loanId, LENDER, H(4))).to.be.revertedWithCustomError(lm, "AgreementMissing");

    await lm.storeAgreement(loanId, "bafyCid", H(4));
    await expect(lm.disburse(loanId, OTHER_LENDER, H(5))).to.be.revertedWithCustomError(lm, "NotTheLender");
    await expect(lm.disburse(loanId, LENDER, H(5))).to.be.revertedWithCustomError(lm, "InsufficientBalance");
  });

  it("refuses overpayment, zero payment, and repaying a closed loan", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const loanId = await assessedLoan(lm, 10_000);
    await lm.approveLoan(loanId, LENDER, 0, H(3));
    await lm.storeAgreement(loanId, "bafyCid", H(4));
    await lm.disburse(loanId, LENDER, H(5));

    await expect(lm.repay(loanId, 0, H(6))).to.be.revertedWithCustomError(lm, "InvalidAmount");
    await expect(lm.repay(loanId, 10_001, H(6))).to.be.revertedWithCustomError(lm, "ExceedsOutstanding");
    await lm.repay(loanId, 10_000, H(6));
    await expect(lm.repay(loanId, 1, H(7))).to.be.revertedWithCustomError(lm, "WrongStatus");
  });

  it("only lets operators write", async function () {
    const { lm } = await networkHelpers.loadFixture(deployFixture);
    const [, stranger] = await ethers.getSigners();
    await expect(lm.connect(stranger).mintCredits(BORROWER, 1)).to.be.revertedWithCustomError(lm, "NotOperator");
  });
});
