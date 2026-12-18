// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { Ownable } from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title LoanManager — TrustLend loan lifecycle on-chain
 * @notice Simulated lending only: amounts are demo credits (dUSD), never real money.
 *
 * Parties are identified by bytes32 ids (keccak256 of the platform user id), so no personal data
 * touches the chain. The platform backend acts as an `operator` (gas relayer); every business rule
 * — roles, state transitions, balances, the risk policy — is enforced here, so an invalid action
 * reverts on-chain no matter who sends it.
 *
 * Tamper evidence: each lifecycle call carries `eventHash`, the hash of the off-chain ledger entry.
 * The contract appends it to the loan's on-chain hash list and folds it into `ledgerHead`, so any
 * later edit of the off-chain record no longer matches what was written here.
 */
contract LoanManager is Ownable {
    enum Role {
        None,
        Borrower,
        Lender,
        Admin,
        Auditor
    }
    enum Status {
        None,
        Applied,
        Assessed,
        Approved,
        Rejected,
        Disbursed,
        Closed
    }
    enum Risk {
        Low,
        Medium,
        High
    }
    enum EventKind {
        Applied,
        RiskAssessed,
        Approved,
        Rejected,
        AgreementStored,
        Disbursed,
        Repaid,
        Closed,
        DocumentStored
    }

    struct Loan {
        bytes32 borrower;
        bytes32 lender;
        uint256 principal;
        uint256 totalDue;
        uint256 repaid;
        uint16 tenureMonths;
        uint16 rateBps;
        uint16 riskScore; // 300–900 credit-style score from the ML model
        Risk riskCategory;
        Status status;
        uint64 createdAt;
        bytes32 ledgerHead;
        string agreementCid;
    }

    /// High-risk loans above this principal are refused by policy (smart-contract rule, not UI).
    uint256 public maxHighRiskPrincipal = 50_000;

    mapping(address => bool) public operators;
    mapping(bytes32 => Role) public roleOf;
    mapping(bytes32 => uint256) public balanceOf; // demo credits
    mapping(bytes32 => bytes32) public credentialHash;
    mapping(bytes32 => bool) public credentialRevoked;

    uint256 public loanCount;
    mapping(uint256 => Loan) private _loans;
    mapping(uint256 => bytes32[]) private _eventHashes;

    event OperatorSet(address indexed operator, bool enabled);
    event PartyRegistered(bytes32 indexed party, Role role);
    event CredentialIssued(bytes32 indexed subject, bytes32 credentialHash);
    event CredentialRevoked(bytes32 indexed subject);
    event CreditsMinted(bytes32 indexed party, uint256 amount, uint256 newBalance);
    event LedgerEvent(uint256 indexed loanId, EventKind kind, bytes32 eventHash, bytes32 ledgerHead);
    event LoanApplied(uint256 indexed loanId, bytes32 indexed borrower, uint256 principal, uint16 tenureMonths);
    event RiskRecorded(uint256 indexed loanId, uint16 score, Risk category);
    event LoanDecision(uint256 indexed loanId, bytes32 indexed lender, bool approved, uint16 rateBps, uint256 totalDue);
    event AgreementStored(uint256 indexed loanId, string cid);
    event LoanDisbursed(uint256 indexed loanId, uint256 amount);
    event LoanRepaid(uint256 indexed loanId, uint256 amount, uint256 outstanding);
    event LoanClosed(uint256 indexed loanId);

    error NotOperator();
    error WrongRole(bytes32 party, Role required, Role actual);
    error WrongStatus(uint256 loanId, Status required, Status actual);
    error InvalidAmount();
    error InvalidTenure();
    error UnknownLoan(uint256 loanId);
    error RiskPolicyViolation(uint256 principal, uint256 maxAllowed);
    error AgreementMissing(uint256 loanId);
    error InsufficientBalance(bytes32 party, uint256 balance, uint256 required);
    error ExceedsOutstanding(uint256 amount, uint256 outstanding);
    error NotTheLender(uint256 loanId);

    modifier onlyOperator() {
        if (!operators[msg.sender] && msg.sender != owner()) revert NotOperator();
        _;
    }

    constructor(address operator) Ownable(msg.sender) {
        if (operator != address(0)) {
            operators[operator] = true;
            emit OperatorSet(operator, true);
        }
    }

    // ───────────── admin ─────────────

    function setOperator(address operator, bool enabled) external onlyOwner {
        operators[operator] = enabled;
        emit OperatorSet(operator, enabled);
    }

    function setMaxHighRiskPrincipal(uint256 value) external onlyOwner {
        maxHighRiskPrincipal = value;
    }

    function registerParty(bytes32 party, Role role) external onlyOperator {
        roleOf[party] = role;
        emit PartyRegistered(party, role);
    }

    function mintCredits(bytes32 party, uint256 amount) external onlyOperator {
        if (amount == 0) revert InvalidAmount();
        balanceOf[party] += amount;
        emit CreditsMinted(party, amount, balanceOf[party]);
    }

    // ───────────── identity ─────────────

    function issueCredential(bytes32 subject, bytes32 hash) external onlyOperator {
        credentialHash[subject] = hash;
        credentialRevoked[subject] = false;
        emit CredentialIssued(subject, hash);
    }

    function revokeCredential(bytes32 subject) external onlyOperator {
        credentialRevoked[subject] = true;
        emit CredentialRevoked(subject);
    }

    // ───────────── loan lifecycle ─────────────

    function applyLoan(
        bytes32 borrower,
        uint256 principal,
        uint16 tenureMonths,
        bytes32 eventHash
    ) external onlyOperator returns (uint256 loanId) {
        _requireRole(borrower, Role.Borrower);
        if (principal == 0) revert InvalidAmount();
        if (tenureMonths == 0 || tenureMonths > 120) revert InvalidTenure();

        loanId = ++loanCount;
        Loan storage l = _loans[loanId];
        l.borrower = borrower;
        l.principal = principal;
        l.tenureMonths = tenureMonths;
        l.status = Status.Applied;
        l.createdAt = uint64(block.timestamp);
        emit LoanApplied(loanId, borrower, principal, tenureMonths);
        _log(loanId, EventKind.Applied, eventHash);
    }

    function recordRisk(uint256 loanId, uint16 score, Risk category, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireStatus(loanId, l, Status.Applied);
        l.riskScore = score;
        l.riskCategory = category;
        l.status = Status.Assessed;
        emit RiskRecorded(loanId, score, category);
        _log(loanId, EventKind.RiskAssessed, eventHash);
    }

    function approveLoan(uint256 loanId, bytes32 lender, uint16 rateBps, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireRole(lender, Role.Lender);
        _requireStatus(loanId, l, Status.Assessed);
        if (l.riskCategory == Risk.High && l.principal > maxHighRiskPrincipal)
            revert RiskPolicyViolation(l.principal, maxHighRiskPrincipal);

        l.lender = lender;
        l.rateBps = rateBps;
        // simple interest over the tenure
        l.totalDue = l.principal + (l.principal * rateBps * l.tenureMonths) / (12 * 10_000);
        l.status = Status.Approved;
        emit LoanDecision(loanId, lender, true, rateBps, l.totalDue);
        _log(loanId, EventKind.Approved, eventHash);
    }

    function rejectLoan(uint256 loanId, bytes32 lender, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireRole(lender, Role.Lender);
        _requireStatus(loanId, l, Status.Assessed);
        l.lender = lender;
        l.status = Status.Rejected;
        emit LoanDecision(loanId, lender, false, 0, 0);
        _log(loanId, EventKind.Rejected, eventHash);
    }

    function storeAgreement(uint256 loanId, string calldata cid, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireStatus(loanId, l, Status.Approved);
        l.agreementCid = cid;
        emit AgreementStored(loanId, cid);
        _log(loanId, EventKind.AgreementStored, eventHash);
    }

    /// Disbursement conditions: approved, agreement on IPFS, called for the deciding lender, lender funded.
    function disburse(uint256 loanId, bytes32 lender, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireStatus(loanId, l, Status.Approved);
        if (l.lender != lender) revert NotTheLender(loanId);
        if (bytes(l.agreementCid).length == 0) revert AgreementMissing(loanId);
        if (balanceOf[lender] < l.principal) revert InsufficientBalance(lender, balanceOf[lender], l.principal);

        balanceOf[lender] -= l.principal;
        balanceOf[l.borrower] += l.principal;
        l.status = Status.Disbursed;
        emit LoanDisbursed(loanId, l.principal);
        _log(loanId, EventKind.Disbursed, eventHash);
    }

    function repay(uint256 loanId, uint256 amount, bytes32 eventHash) external onlyOperator {
        Loan storage l = _loan(loanId);
        _requireStatus(loanId, l, Status.Disbursed);
        if (amount == 0) revert InvalidAmount();
        uint256 due = l.totalDue - l.repaid;
        if (amount > due) revert ExceedsOutstanding(amount, due);
        if (balanceOf[l.borrower] < amount) revert InsufficientBalance(l.borrower, balanceOf[l.borrower], amount);

        balanceOf[l.borrower] -= amount;
        balanceOf[l.lender] += amount;
        l.repaid += amount;
        emit LoanRepaid(loanId, amount, l.totalDue - l.repaid);
        _log(loanId, EventKind.Repaid, eventHash);

        if (l.repaid == l.totalDue) {
            l.status = Status.Closed;
            emit LoanClosed(loanId);
        }
    }

    /// Anchors any other ledger entry (e.g. a supporting document) for an existing loan.
    function recordDocument(uint256 loanId, bytes32 eventHash) external onlyOperator {
        _loan(loanId);
        _log(loanId, EventKind.DocumentStored, eventHash);
    }

    // ───────────── views ─────────────

    function getLoan(uint256 loanId) external view returns (Loan memory) {
        return _loans[loanId];
    }

    function getEventHashes(uint256 loanId) external view returns (bytes32[] memory) {
        return _eventHashes[loanId];
    }

    function outstanding(uint256 loanId) external view returns (uint256) {
        Loan storage l = _loans[loanId];
        return l.totalDue - l.repaid;
    }

    // ───────────── internals ─────────────

    function _loan(uint256 loanId) private view returns (Loan storage l) {
        l = _loans[loanId];
        if (l.status == Status.None) revert UnknownLoan(loanId);
    }

    function _requireRole(bytes32 party, Role role) private view {
        if (roleOf[party] != role) revert WrongRole(party, role, roleOf[party]);
    }

    function _requireStatus(uint256 loanId, Loan storage l, Status status) private view {
        if (l.status != status) revert WrongStatus(loanId, status, l.status);
    }

    function _log(uint256 loanId, EventKind kind, bytes32 eventHash) private {
        Loan storage l = _loans[loanId];
        l.ledgerHead = keccak256(abi.encodePacked(l.ledgerHead, eventHash));
        _eventHashes[loanId].push(eventHash);
        emit LedgerEvent(loanId, kind, eventHash, l.ledgerHead);
    }
}
