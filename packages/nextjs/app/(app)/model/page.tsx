import PageHeader from "@/components/dashboard/PageHeader";
import { Card, Stat } from "@/components/lend/ui";
import { MODEL, SAMPLE_APPLICANTS, predict } from "@/lib/risk";
import { AlertTriangle, BrainCircuit, Database, Gauge, Scale } from "lucide-react";

export const metadata = { title: "AI risk model" };

export default function ModelPage() {
  const lr = MODEL.metrics.logistic_regression;
  const gb = MODEL.metrics.gradient_boosting_benchmark;
  const maxW = Math.max(...MODEL.features.map(f => Math.abs(f.weight)));
  const samples = (Object.keys(SAMPLE_APPLICANTS) as (keyof typeof SAMPLE_APPLICANTS)[]).map(k => {
    const s = SAMPLE_APPLICANTS[k];
    return { k, s, r: predict(s.a, s.amount, s.tenure) };
  });

  return (
    <>
      <PageHeader
        title="AI credit-risk model"
        subtitle="A real model trained on a synthetic dataset (ml/train.py). Every score in the app is computed by it — nothing is hard-coded."
      />
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label="Test ROC-AUC"
            value={lr.auc.toFixed(3)}
            hint={`Gradient boosting benchmark: ${gb.auc.toFixed(3)}`}
            icon={<Gauge className="size-4" />}
          />
          <Stat
            label="Brier score"
            value={lr.brier.toFixed(3)}
            hint="Calibration (lower is better)"
            icon={<Scale className="size-4" />}
          />
          <Stat
            label="Training rows"
            value={MODEL.metrics.dataset.train.toLocaleString()}
            hint={`${MODEL.metrics.dataset.test.toLocaleString()} held out for testing`}
            icon={<Database className="size-4" />}
          />
          <Stat label="Model" value="LogReg" hint={`v${MODEL.version}`} icon={<BrainCircuit className="size-4" />} />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Learned weights" subtitle="Per standardised unit. Positive = raises the probability of default.">
            <ul className="space-y-2.5">
              {[...MODEL.features]
                .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
                .map(f => (
                  <li key={f.key} className="grid grid-cols-[1fr_1.1fr] items-center gap-3 text-sm">
                    <span className="font-semibold text-ink">{f.label}</span>
                    <div className="relative h-5 rounded-md bg-paper">
                      <span className="absolute inset-y-0 left-1/2 w-px bg-mist" />
                      <span
                        className={`absolute inset-y-1 rounded ${f.weight > 0 ? "bg-red-400/80" : "bg-emerald-400/80"}`}
                        style={
                          f.weight > 0
                            ? { left: "50%", width: `${(f.weight / maxW) * 50}%` }
                            : { right: "50%", width: `${(-f.weight / maxW) * 50}%` }
                        }
                      />
                      <span className="absolute inset-0 grid place-items-center font-mono text-[10px] font-bold text-ink/60">
                        {f.weight > 0 ? "+" : ""}
                        {f.weight.toFixed(2)}
                      </span>
                    </div>
                  </li>
                ))}
            </ul>
          </Card>

          <Card
            title="How well the categories separate"
            subtitle="Actual default rate in the held-out test set, per predicted category."
          >
            <div className="space-y-4">
              {(["Low", "Medium", "High"] as const).map(c => {
                const rate = lr.default_rate_by_category[c] ?? 0;
                return (
                  <div key={c}>
                    <div className="flex justify-between text-sm">
                      <span className="font-bold text-ink">{c} risk</span>
                      <span className="text-ink/60">
                        {(rate * 100).toFixed(1)}% defaulted · {(lr.share_by_category[c] * 100).toFixed(0)}% of
                        applicants
                      </span>
                    </div>
                    <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-paper">
                      <div
                        className={`h-full rounded-full ${c === "Low" ? "bg-emerald-500" : c === "Medium" ? "bg-amber-500" : "bg-red-500"}`}
                        style={{ width: `${rate * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              <p className="text-xs text-ink/50">
                Thresholds on the predicted probability of default: Low &lt; {MODEL.thresholds.low_max * 100}%, Medium
                &lt; {MODEL.thresholds.medium_max * 100}%, otherwise High. Score = 900 − 600 × PD.
              </p>
            </div>
          </Card>
        </div>

        <Card title="Sample inputs and outputs" subtitle="The three “sample” buttons on the application form.">
          <div className="grid gap-4 md:grid-cols-3">
            {samples.map(({ k, s, r }) => (
              <div key={k} className="rounded-2xl bg-paper p-4">
                <p className="text-sm font-extrabold capitalize text-ink">{k} applicant</p>
                <pre className="mt-2 overflow-x-auto text-[11px] leading-relaxed text-ink/60">
                  {JSON.stringify({ amount: s.amount, tenure: s.tenure, ...s.a }, null, 1)}
                </pre>
                <p className="mt-2 text-sm font-bold text-ocean">
                  → {r.category} risk · score {r.score} · PD {(r.pd * 100).toFixed(1)}%
                </p>
              </div>
            ))}
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Data & method">
            <ul className="space-y-2 text-sm text-ink/70">
              <li>
                • {MODEL.metrics.dataset.rows.toLocaleString()} synthetic applicants,{" "}
                {(MODEL.metrics.dataset.default_rate * 100).toFixed(1)}% defaults, generated by a hidden noisy rule the
                model never sees.
              </li>
              <li>
                • Features: debt-to-income, loan-to-income, repayment history, missed payments, employment, utilisation,
                savings, tenure, income.
              </li>
              <li>
                • <b>No protected attributes</b> (gender, age, religion, caste, location) are generated or used.
              </li>
              <li>
                • Logistic regression chosen for explainability: each factor&apos;s contribution = weight × standardised
                value, so explanations are exact, not approximations.
              </li>
              <li className="break-all">
                • Dataset SHA-256{" "}
                <span className="font-mono text-[11px]">{MODEL.metrics.dataset.sha256.slice(0, 24)}…</span>; model hash
                recorded with every risk event on-chain.
              </li>
            </ul>
          </Card>
          <Card
            title={
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-500" /> Limitations
              </span>
            }
          >
            <ul className="space-y-2 text-sm text-ink/70">
              {MODEL.limitations.map(l => (
                <li key={l}>• {l}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
