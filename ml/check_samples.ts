import { SAMPLE_APPLICANTS, predict, templateExplanation } from "../packages/nextjs/lib/risk";
for (const [k, s] of Object.entries(SAMPLE_APPLICANTS)) {
  const r = predict(s.a, s.amount, s.tenure);
  console.log(k, r.category, r.score, r.pd, "|", templateExplanation(r.category, r.pd, r.factors));
}
