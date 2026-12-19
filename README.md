# TrustLend — AI-powered, blockchain-based smart lending

TrustLend is a working prototype of a transparent, identity-verified and auditable lending platform.
Borrowers apply with **synthetic** financial data and get an **explainable AI risk score**. Lenders approve or reject
through a **smart contract** that enforces the loan rules. Every event goes into a **hash-linked ledger anchored on
Ethereum Sepolia**, and loan agreements are stored on **IPFS**.

> Demonstration only: all data is synthetic, money is simulated "demo credits", and chain activity runs on the
> Sepolia **test** network. It is not a real lender and does not make real credit decisions.

| | |
|---|---|
| **Live app** | **https://www.dhanadev.tech** |
| Smart contract | [`LoanManager` on Sepolia — 0x5d20e02add145546076f7ff3f3739898b7effbe0](https://sepolia.etherscan.io/address/0x5d20e02add145546076f7ff3f3739898b7effbe0) |
| Platform relayer (pays gas) | [0xBda2fF5Acc37000571bc757460d3c1003b788772](https://sepolia.etherscan.io/address/0xBda2fF5Acc37000571bc757460d3c1003b788772) |
| Public credential checker | https://www.dhanadev.tech/verify |

---

## The five mandatory technologies

| # | Technology | Where it lives | Evidence to show judges |
|---|---|---|---|
| 1 | **Digital identity & access** | Supabase Auth (email OTP / Google) + roles (`borrower`, `lender`, `admin`, `auditor`). Each user gets a **W3C-style verifiable credential** signed with the platform's Ethereum key (EIP-191); its hash is stored on-chain. | `/identity` → issue credential → `/verify` shows ✅. "Try a forged copy" → ❌. Role guards on pages, APIs and **in the contract**. |
| 2 | **Blockchain & tamper-evident records** | `ledger_events` table: every event's hash = keccak256(content + previous hash). Each hash is also pushed to `LoanManager.getEventHashes()` and folded into an on-chain `ledgerHead`. | Loan page → *Verify integrity* (green) → *Simulate tampering* as auditor → *Verify* turns **red** at the exact event. |
| 3 | **Smart contracts** | [`packages/hardhat/contracts/LoanManager.sol`](packages/hardhat/contracts/LoanManager.sol): state machine Applied → Assessed → Approved/Rejected → Disbursed → Closed, on-chain role registry, demo-credit balances, high-risk policy cap. | 10 passing tests (`yarn test`), Etherscan transactions, and the in-app **smart-contract console** showing both successful and **reverted** calls. |
| 4 | **AI / ML** | [`ml/train.py`](ml/train.py) trains a logistic regression on 6,000 synthetic applicants (gradient boosting as a benchmark). The exported model runs in [`lib/risk.ts`](packages/nextjs/lib/risk.ts). | `/model` page: ROC-AUC, per-category default rates, weights, sample I/O. Every loan shows its score, category and per-factor explanation. |
| 5 | **Decentralised storage** | Pinata / IPFS. The agreement PDF is **generated automatically on approval** and pinned; borrowers can add supporting documents. | Loan page → Documents → CID, *Retrieve from IPFS*, *Verify integrity* (re-downloads and checks the SHA-256). |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js UI<br/>borrower · lender · admin · auditor]
  end
  subgraph "Next.js server (Vercel)"
    API[API routes<br/>role checks]
    ML[Risk model<br/>logistic regression]
    LED[Hash-linked ledger]
    REL[Relayer wallet<br/>pays test gas]
    VC[Credential signer<br/>EIP-191]
  end
  DB[(Supabase Postgres<br/>profiles · loans · ledger_events · documents)]
  SC[[LoanManager.sol<br/>Ethereum Sepolia]]
  IPFS[(IPFS via Pinata)]
  LLM[Groq GPT-OSS / Gemini - optional<br/>rewords explanation]

  UI -->|HTTPS| API
  API --> ML
  ML -. factors .-> LLM
  API --> LED --> DB
  API -->|dry-run rule check| SC
  LED -->|event hashes, in order| REL --> SC
  API --> VC -->|credential hash| REL
  API -->|agreement PDF / docs| IPFS
```

**One loan, step by step**

1. **Apply** (borrower): the server dry-runs `applyLoan` against the contract (role, amount, tenure). If it passes, the **model scores** the application, and two ledger events (`applied`, `risk_assessed`) are written with chained hashes.
2. **Anchor**: in the background the relayer submits each event to the contract **in order**. The contract appends the hash and updates `ledgerHead`.
3. **Decide** (lender): `approveLoan` / `rejectLoan` are dry-run first. Invalid calls (wrong role, wrong state, the high-risk cap) are refused and logged with the contract's revert reason. On approval, the agreement PDF is generated, pinned to IPFS, and its CID is stored on-chain.
4. **Disburse** (lender): the contract checks it's approved, the agreement CID exists, the caller is the approving lender, and the lender has enough balance.
5. **Repay** (borrower): the contract rejects ₹0, over-payment, and payments on closed loans. The loan closes automatically at zero outstanding.
6. **Audit** (auditor): recomputes every hash and link, and compares them with the on-chain hashes and head.

## AI/ML model

- **Data:** 6,000 synthetic applicants generated by `ml/train.py` (seeded, reproducible; CSV in `ml/data/`). The default label comes from a hidden noisy rule that the model never sees.
- **Features:** debt-to-income, loan-to-income, on-time repayment ratio, missed payments (12 months), employment years, credit utilisation, savings buffer, tenure, log income. **No protected attributes** (gender, age, religion, caste, location).
- **Model:** standardised logistic regression. Explanation = `weight × standardised value` per feature. This is the model's own exact decomposition, not an approximation.
- **Results (held-out 25%):** ROC-AUC ≈ 0.81 (gradient-boosting benchmark ≈ 0.79). Actual default rate ≈ 7% for Low, 23% for Medium and 57% for High. See `ml/reports/metrics.json`.
- **Output:** probability of default → category (Low < 15% ≤ Medium < 35% ≤ High) → score `900 − 600 × PD`.
- **Sample input → output:**

  | Applicant | Input (abridged) | Output |
  |---|---|---|
  | Strong | income ₹85k, EMIs ₹6k, 98% on-time, 0 missed, ₹1.2L / 24 mo | **Low**, score ≈ 898 |
  | Average | income ₹32k, EMIs ₹6k, 84% on-time, 1 missed, ₹1.5L / 24 mo | **Medium**, score ≈ 775 |
  | Risky | income ₹16k, EMIs ₹6.5k, 62% on-time, 4 missed, ₹40k / 12 mo | **High**, score ≈ 360 |

- **Optional LLM wording:** if `GROQ_API_KEY` (or `GEMINI_API_KEY`) is set, the LLM only *rewords* the model's factor list into a sentence. The score and category always come from the trained model.

Retrain: `pip install scikit-learn pandas numpy && python ml/train.py` (rewrites `packages/nextjs/lib/model/credit_model.json`).

## How we verify documents are real

Short answer: **we prove a document has not been faked or changed after it entered the system, and a person approves who it belongs to.** We do not claim to check a real government ID against a government database. The hackathon rules forbid real Aadhaar/PAN, so every ID here is synthetic.

| Layer | What it proves | How | Where to see it |
|---|---|---|---|
| 1. Fingerprint at upload | The exact file the borrower sent | SHA-256 of the bytes is computed on the server the moment the file arrives and stored with the record | Documents tab → *SHA-256* |
| 2. Content address on IPFS | Nobody can swap the file later | The file is pinned to IPFS; its CID is derived from its content, so a changed file gets a different CID | Documents tab → CID → *Retrieve from IPFS* |
| 3. Integrity check | The stored file is still the original | *Verify integrity* downloads the file again from IPFS and recomputes SHA-256; it must equal the hash from step 1 (green ✓, red ✗ if not) | Documents tab → *Verify integrity* |
| 4. On-chain anchor | Even our own database cannot be edited quietly | The loan agreement's CID and every lifecycle event hash are written to the `LoanManager` contract on Sepolia; the identity credential hash is stored on-chain | Loan page → *Verify integrity*; Sepolia Etherscan |
| 5a. DigiLocker (demo), a few minutes | The card comes from the issuer, not the customer | After *Fetch details* a simulated issuer creates a sealed ID-card PDF and emails it. Choosing DigiLocker redirects to a consent page (*Allow / Deny*); on Allow the issuer's own copy is used, so nothing can be swapped, and KYC is approved automatically | Verify identity → Fetch details → *Continue to DigiLocker* → Allow → ✅ |
| 5b. Manual review, up to 2–3 days (upload must be byte-identical to the issued card; an *edited copy* is rejected instantly) | The document matches the person | An admin compares the uploaded document with the name, city and demo ID before approving; the decision and reason are logged | Admin → KYC queue |
| 6. One person, one account | No duplicate identities | Demo ID and mobile number are stored as keyed hashes (HMAC); the same ID or number cannot verify a second account | Try reusing an ID → refused |
| 7. Signed credential | The approval itself is authentic | After approval the platform issues a credential signed with its Ethereum key (EIP-191); anyone can check it at `/verify`, and a single changed field fails | `/verify` → *Try a forged copy* → ❌ |
| 8. Fake-format guard | No real identity data collected | Anything shaped like a real Aadhaar (12 digits) or PAN is refused; only `DEMO` + 8 digits is accepted | KYC form |

**"What if someone types a wrong income?"** They can't. In KYC the customer types only a demo ID (`DEMO` + 8 digits), name, date of birth and city, and taps **Fetch details**. The ID's digits pick their record in a synthetic credit bureau (digits mod 400 → one row of the model's own 6,000-row dataset, sampled into `packages/nextjs/server/bureau.json`): income, existing EMIs, job years, savings, credit utilisation and repayment record. From then on everything is locked 🔒, the ID belongs to that customer only (nobody else can use it), and the server reads these values from its sealed record and ignores anything the browser sends. DigiLocker (demo) then issues a sealed ID-card PDF from those details and emails it. To finish KYC the customer either **allows access on the DigiLocker (demo) consent page** (the card comes straight from the issuer → verified in minutes) or **uploads the emailed card** for manual review (2–3 days); an edited or different file is rejected immediately. In a real launch the bureau record comes from the Account Aggregator framework / a credit bureau and the card from the real DigiLocker.

**In production**, layers 1–7 stay the same; layer 5a's simulated issuer is replaced by the real DigiLocker requester API (API Setu), where the issuing authority digitally signs the document and we check that signature instead of our demo seal. Real DigiLocker is not connected because access needs an approved requester organisation and returns real Aadhaar/PAN data, which the hackathon rules forbid. On top of that you could add OCR to match the name on the document against the form, and face match against a selfie.

## Accounts & roles

**Demo accounts** (synthetic data only). On the login page, click a role under *Demo accounts* to fill these in, then type the captcha.

| Role | Email | Password |
|---|---|---|
| Borrower | `borrower@trustlend.demo` | `TrustLend@2026` |
| Lender | `lender@trustlend.demo` | `TrustLend@2026` |
| Admin | `admin@trustlend.demo` | `TrustLend@2026` |
| Auditor | `auditor@trustlend.demo` | `TrustLend@2026` |

Recreate them any time: `cd packages/nextjs && npx tsx --env-file=.env.local scripts/seed-demo.ts`

**Your own accounts:**

1. **Sign up** at https://www.dhanadev.tech/signup and pick **Borrower** or **Lender** (email OTP or *Continue with Google*).
2. **Admin** and **Auditor** are never self-assigned. The first admin is promoted from the server:
   ```bash
   cd packages/nextjs && npx tsx --env-file=.env.local scripts/set-role.ts you@example.com admin
   ```
   After that, the admin grants roles from **Admin → Users**.
3. Logging in with a password asks for a **captcha**, checked on the server. On the **Customer** tab it's a picture captcha ("tap every picture of a car", a 3×3 grid with random tilt, colour and noise); on the **Staff** tab it's five distorted digits, followed by the Microsoft Authenticator code. Using the wrong tab for an account is refused.

**Forgot / change payment PIN** (customer → *Account & security*, or *Forgot PIN?* on the payment screen) takes four checks in order: the picture captcha → upload the PAN card (demo) PDF, which must be byte-identical to the issued card → a 6-digit email code (shown on screen for `@trustlend.demo` accounts, which can't receive mail) → the new PIN twice plus typing `CONFIRM`. Each step unlocks the next with a short-lived signed ticket; trivial PINs are refused, and the change is logged, notified and emailed. **Continue with Google** stays locked until the captcha is solved; the solved captcha becomes a 10-minute httpOnly ticket, and the Google callback refuses any sign-in without it, so a bot with its own Google account can't skip the check.

## Run locally

Requirements: Node ≥ 22, Yarn, Python 3.10+ (only to retrain), a Supabase project, a Pinata JWT, an Alchemy key.

```bash
yarn install

# 1) database: paste supabase/schema.sql into Supabase → SQL Editor → Run

# 2) environment: packages/nextjs/.env.local (see .env.example)
#    NEXT_PUBLIC_TARGET_NETWORK=sepolia, Supabase URL/keys, SUPABASE_SERVICE_ROLE_KEY,
#    PINATA_JWT, NEXT_PUBLIC_PINATA_GATEWAY, NEXT_PUBLIC_ALCHEMY_API_KEY,
#    RELAYER_PRIVATE_KEY (platform relayer, fund it with Sepolia ETH), OTP_SECRET, Brevo SMTP, optional GROQ_API_KEY or GEMINI_API_KEY

# 3) contract: packages/hardhat/.env needs ALCHEMY_API_KEY, LOAN_OPERATOR=<relayer address>
yarn generate                      # deployer wallet (fund it with Sepolia ETH)
yarn test                          # 10 contract tests: success + failure conditions
yarn deploy --network sepolia      # deploys LoanManager, writes its address for the app

# 4) app
yarn start                         # http://localhost:3000

# 5) first admin (after signing up in the app)
cd packages/nextjs && npx tsx --env-file=.env.local scripts/set-role.ts you@example.com admin

# 6) optional: full end-to-end check against the real contract (creates and deletes temporary accounts)
npx tsx --env-file=.env.local scripts/smoke-e2e.ts https://www.dhanadev.tech
```

## Live demo guide (≈ 7 minutes)

**Before the session:** open https://www.dhanadev.tech in three separate browser profiles (e.g. Chrome, Chrome Incognito, Edge)
and log in as a **borrower**, a **lender** and an **auditor**. Keep one admin account ready too.
Each blockchain step takes 10–30 s on Sepolia; the timeline shows *Queued → Mining → On-chain ✓* by itself, so keep talking while it confirms.
Prepare one finished loan beforehand as a fallback.

| # | Who | Do this | Say this |
|---|---|---|---|
| 1 | — | Landing page | "Lending lacks trust: decisions are opaque, records can be edited, documents swapped. TrustLend fixes all three." |
| 2 | Borrower | **Identity** → *Issue credential* → wait for *anchored* → *Verify it publicly* → 4 green checks → *Try a forged copy* → ❌ | "A signed credential whose hash lives on-chain. Change one field and it fails." |
| 3 | Borrower | **Apply** → *Risky* sample → show the live **High** risk preview and policy warning → switch to *Strong* sample → *Submit* | "A real logistic-regression model, trained on 6,000 synthetic applicants, AUC 0.81. No protected attributes." |
| 4 | Borrower | Open the loan → score gauge, factor bars, explanation; **Model** page for metrics | "Every score shows *why*. The LLM only rewords the factors; the number is the model's." |
| 5 | Lender | Approve the loan → agreement PDF appears with its **IPFS CID** → *Verify integrity* | "The agreement is generated, pinned to IPFS, and its CID stored in the contract." |
| 6 | Lender | *Disburse* → click an event's **Etherscan** link | "Each step is a real Sepolia transaction, gas paid by the platform." |
| 7 | Borrower | *Repay* part, then the rest → status **Closed** | "The contract tracks the balance and closes the loan." |
| 8 | Any | **Contract console**: repay more than owed, repay ₹0, approve as borrower | "Invalid actions are rejected by the contract itself: `ExceedsOutstanding`, `InvalidAmount`, `WrongRole`." |
| 9 | Auditor | *Verify integrity* (green) → *Simulate tampering* → *Verify* → **red at that exact event** → *Restore* | "Edit the database and you're caught: the chain still holds the original hash." |
| 10 | Admin | **Users** (assign roles), **Products**, **Activity** (all chain calls + relayer balance) | "Role-based access everywhere: page, API, and contract." |

**Likely questions**
- *Is the AI hard-coded?* No: `ml/train.py` trains it; `/model` shows metrics, weights and sample inputs/outputs.
- *Where is personal data?* Nowhere on-chain. Parties are `keccak256(user id)`; all applicant data is synthetic.
- *Why a relayer?* So users never need crypto; the contract still enforces every rule and role.

## Repository map

```
ml/                         dataset generator + training + metrics (Python, scikit-learn)
packages/hardhat/
  contracts/LoanManager.sol loan lifecycle, roles, credits, credential registry, ledger head
  test/LoanManager.ts       10 tests: happy path + every failure condition
  deploy/                   deployment (rocketh)
packages/nextjs/
  app/(app)/                dashboard, loans, apply, identity, model, audit, admin pages
  app/api/                  loans, decisions, disburse, repay, documents, ledger, identity, admin
  server/                   chain (viem relayer), ledger (hash chain + verify), loans, identity (VC), agreement (PDF)
  lib/risk.ts               model inference + explanations (shared by server and live preview)
supabase/schema.sql         tables: profiles, loan_products, loans, ledger_events, documents, contract_calls
```

## Security & responsible design

- Personal data never goes on-chain. Parties are `keccak256(user id)`.
- Service-role key, relayer key, Pinata JWT and SMTP credentials are server-only. RLS is enabled on every table.
- Every state change is checked three times: the page guard, the API role check, then the smart contract.
- Password login goes through a server route that first checks a self-hosted captcha: pictures for customers, digits for staff (HMAC-signed answer, 3-minute expiry; the correct tiles are never sent to the browser).
- The OTP flow uses signed, httpOnly, short-lived cookies. Codes are HMAC'd, never stored in plain text.
- No real identity documents, bank data or protected attributes are collected. The forms say so.

## Known limitations

- The model is trained on synthetic data only. Its thresholds and rates are illustrative, and it has not been audited for fairness on real populations.
- The relayer pays gas, so on-chain role checks protect the *rules*, while user authentication happens in the app (a deliberate, gasless UX choice).
- Sepolia confirmations take about 12 s per event; the UI shows each event as *Queued / Mining / On-chain*.
- The credential is a demo assurance level, signed by a single platform key; there is no revocation UI yet (the contract supports it).
- The free IPFS gateway can be slow on the first retrieval.
- The login captcha guards the app's login route; Supabase's own password endpoint stays reachable with the public key unless Supabase's built-in CAPTCHA (hCaptcha/Turnstile) is also enabled.

## Built with

Next.js 16 · React 19 · Tailwind / DaisyUI · Scaffold-ETH 2 · Hardhat · Solidity 0.8.30 · OpenZeppelin · viem / wagmi ·
Supabase · Pinata (IPFS) · pdf-lib · scikit-learn · Brevo SMTP · optional Groq / Gemini.
