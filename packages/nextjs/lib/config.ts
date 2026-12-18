// Rename the app / copy in one place.
export const APP_NAME = "TrustLend";
export const APP_TAGLINE =
  "Transparent, identity-verified lending: explainable AI risk scores, smart-contract loan rules and a tamper-evident audit trail.";

// Shared demo accounts for judges (synthetic data only). Created by scripts/seed-demo.ts.
export const DEMO_PASSWORD = "TrustLend@2026";
export const DEMO_ACCOUNTS = [
  { role: "Borrower", email: "borrower@trustlend.demo" },
  { role: "Lender", email: "lender@trustlend.demo" },
  { role: "Admin", email: "admin@trustlend.demo" },
  { role: "Auditor", email: "auditor@trustlend.demo" },
] as const;
