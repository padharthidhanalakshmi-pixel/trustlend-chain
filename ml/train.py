"""
TrustLend credit-risk model — synthetic data generation + training + export.

Run:  python ml/train.py
Writes:
  ml/data/synthetic_loans.csv          the full synthetic dataset (no real people)
  ml/reports/metrics.json              hold-out metrics for both candidate models
  packages/nextjs/lib/model/credit_model.json   the exported model the app runs

Design choices (explain these to the judges):
  * Only financial-behaviour features. No gender, age, religion, caste, location or any protected
    attribute is generated or used.
  * The label is "defaulted within the loan term", produced by a hidden noisy rule — the model never
    sees that rule, it has to learn it from examples.
  * Logistic regression is the production model because every prediction decomposes exactly into
    per-feature contributions (weight × standardised value), which gives a faithful explanation.
    A gradient-boosting model is trained as a benchmark to show what accuracy we trade for that.
"""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, confusion_matrix, roc_auc_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parent
SEED = 42
N = 6000

# Feature order is the contract between this script and the TypeScript inference code.
FEATURES = [
    ("debt_to_income", "Debt-to-income ratio", "ratio"),
    ("loan_to_income", "Loan amount vs. annual income", "ratio"),
    ("on_time_ratio", "On-time repayment history", "ratio"),
    ("missed_payments_12m", "Missed payments (last 12 months)", "count"),
    ("employment_years", "Years in current employment", "years"),
    ("credit_utilization", "Credit utilisation", "ratio"),
    ("savings_months", "Savings buffer (months of income)", "months"),
    ("tenure_months", "Loan tenure", "months"),
    ("log_income", "Monthly income (log scale)", "log"),
]
CATEGORY_THRESHOLDS = {"low_max": 0.15, "medium_max": 0.35}  # probability of default


def emi(principal: np.ndarray, tenure: np.ndarray, annual_rate: float = 0.12) -> np.ndarray:
    r = annual_rate / 12
    return principal * r * (1 + r) ** tenure / ((1 + r) ** tenure - 1)


def generate(n: int, rng: np.random.Generator) -> pd.DataFrame:
    income = np.clip(rng.lognormal(mean=np.log(35_000), sigma=0.55, size=n), 8_000, 300_000).round(-2)
    existing_emi = (income * np.clip(rng.beta(1.6, 9, size=n), 0, 0.6)).round(-2)
    tenure = rng.choice([6, 12, 18, 24, 36, 48, 60], size=n, p=[0.08, 0.22, 0.12, 0.22, 0.18, 0.1, 0.08])
    loan_amount = np.clip(income * rng.lognormal(mean=np.log(3.5), sigma=0.6, size=n), 10_000, 1_500_000).round(-3)
    on_time = np.clip(rng.beta(9, 1.6, size=n), 0.3, 1.0).round(3)
    missed = rng.poisson(lam=np.clip((1 - on_time) * 9, 0.05, None)).clip(0, 12)
    employment = np.clip(rng.gamma(shape=2.0, scale=3.0, size=n), 0, 35).round(1)
    utilization = np.clip(rng.beta(2.2, 3.0, size=n), 0, 1).round(3)
    savings_months = np.clip(rng.gamma(shape=1.6, scale=2.2, size=n), 0, 36).round(1)

    df = pd.DataFrame(
        {
            "monthly_income": income,
            "existing_emi": existing_emi,
            "loan_amount": loan_amount,
            "tenure_months": tenure,
            "on_time_ratio": on_time,
            "missed_payments_12m": missed,
            "employment_years": employment,
            "credit_utilization": utilization,
            "savings_months": savings_months,
        }
    )
    df = add_derived(df)

    # Hidden "true" default process (unknown to the model) + noise.
    logit = (
        -2.0
        + 3.6 * (df.debt_to_income - 0.35)
        + 0.9 * (df.loan_to_income - 0.5)
        - 5.0 * (df.on_time_ratio - 0.85)
        + 0.35 * df.missed_payments_12m
        - 0.07 * df.employment_years
        + 1.6 * (df.credit_utilization - 0.4)
        - 0.09 * df.savings_months
        + 0.008 * (df.tenure_months - 24)
        - 0.35 * (df.log_income - np.log(35_000))
        + rng.normal(0, 0.6, size=n)
    )
    df["defaulted"] = (rng.random(n) < 1 / (1 + np.exp(-logit))).astype(int)
    return df


def add_derived(df: pd.DataFrame) -> pd.DataFrame:
    new_emi = emi(df.loan_amount.to_numpy(), df.tenure_months.to_numpy())
    df["debt_to_income"] = ((df.existing_emi + new_emi) / df.monthly_income).round(4)
    df["loan_to_income"] = (df.loan_amount / (df.monthly_income * 12)).round(4)
    df["log_income"] = np.log(df.monthly_income).round(5)
    return df


def category(pd_: np.ndarray) -> np.ndarray:
    return np.where(pd_ < CATEGORY_THRESHOLDS["low_max"], "Low", np.where(pd_ < CATEGORY_THRESHOLDS["medium_max"], "Medium", "High"))


def main() -> None:
    rng = np.random.default_rng(SEED)
    df = generate(N, rng)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "reports").mkdir(exist_ok=True)
    csv_path = ROOT / "data" / "synthetic_loans.csv"
    df.to_csv(csv_path, index=False)
    dataset_sha = hashlib.sha256(csv_path.read_bytes()).hexdigest()

    names = [f for f, _, _ in FEATURES]
    X, y = df[names].to_numpy(), df["defaulted"].to_numpy()
    X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, random_state=SEED, stratify=y)

    scaler = StandardScaler().fit(X_tr)
    lr = LogisticRegression(max_iter=2000, C=1.0).fit(scaler.transform(X_tr), y_tr)
    gb = GradientBoostingClassifier(random_state=SEED).fit(X_tr, y_tr)

    def evaluate(p: np.ndarray) -> dict:
        cats_true = np.where(y_te == 1, "Defaulted", "Repaid")
        cats = category(p)
        return {
            "auc": round(float(roc_auc_score(y_te, p)), 4),
            "accuracy_at_0.5": round(float(accuracy_score(y_te, p >= 0.5)), 4),
            "brier": round(float(brier_score_loss(y_te, p)), 4),
            "default_rate_by_category": {
                c: round(float(y_te[cats == c].mean()), 4) if (cats == c).any() else None for c in ["Low", "Medium", "High"]
            },
            "share_by_category": {c: round(float((cats == c).mean()), 4) for c in ["Low", "Medium", "High"]},
            "confusion_matrix_at_0.5": confusion_matrix(y_te, p >= 0.5).tolist(),
            "_labels": sorted(set(cats_true)),
        }

    p_lr = lr.predict_proba(scaler.transform(X_te))[:, 1]
    p_gb = gb.predict_proba(X_te)[:, 1]
    metrics = {
        "dataset": {"rows": N, "train": len(y_tr), "test": len(y_te), "default_rate": round(float(y.mean()), 4), "sha256": dataset_sha},
        "logistic_regression": evaluate(p_lr),
        "gradient_boosting_benchmark": evaluate(p_gb),
    }
    for m in ("logistic_regression", "gradient_boosting_benchmark"):
        metrics[m].pop("_labels")
    (ROOT / "reports" / "metrics.json").write_text(json.dumps(metrics, indent=2))

    model = {
        "name": "TrustLend credit-risk model",
        "type": "logistic_regression",
        "version": datetime.now(timezone.utc).strftime("%Y.%m.%d-%H%M"),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "target": "probability the borrower defaults within the loan term (synthetic)",
        "features": [
            {"key": k, "label": label, "unit": unit, "mean": float(mu), "std": float(sd), "weight": float(w)}
            for (k, label, unit), mu, sd, w in zip(FEATURES, scaler.mean_, scaler.scale_, lr.coef_[0])
        ],
        "intercept": float(lr.intercept_[0]),
        "thresholds": CATEGORY_THRESHOLDS,
        "score": {"min": 300, "max": 900, "formula": "round(900 - 600 * pd)"},
        "metrics": metrics,
        "limitations": [
            "Trained only on synthetic data generated for this demo; it has never seen real borrowers.",
            "Not a real credit decision. Category thresholds are illustrative policy choices.",
            "No protected attributes are used, but fairness has not been audited on real populations.",
            "Linear model: it cannot capture interactions beyond the engineered ratios.",
        ],
    }
    out = REPO / "packages" / "nextjs" / "lib" / "model" / "credit_model.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(model, indent=2))

    print(f"rows={N} default_rate={y.mean():.3f}")
    print(f"LogReg   AUC={metrics['logistic_regression']['auc']}  brier={metrics['logistic_regression']['brier']}")
    print(f"GB bench AUC={metrics['gradient_boosting_benchmark']['auc']}")
    print("category default rates:", metrics["logistic_regression"]["default_rate_by_category"])
    print("category shares:", metrics["logistic_regression"]["share_by_category"])
    for f in model["features"]:
        print(f"  {f['key']:<22} w={f['weight']:+.3f}")
    print(f"exported -> {out.relative_to(REPO)}")


if __name__ == "__main__":
    main()
