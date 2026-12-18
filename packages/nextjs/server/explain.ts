import { templateExplanation } from "@/lib/risk";
import type { ExplanationSource, FactorContribution, RiskCategory } from "@/types/app";
import "server-only";

type Explanation = { text: string; source: ExplanationSource };

/**
 * Turns the model's own factor contributions into one or two plain sentences.
 * The decision is always the trained model's; the LLM (optional) only rewords it, and is told not
 * to add facts. Groq is tried first, then Gemini, then a deterministic template.
 */
export async function explain(category: RiskCategory, pd: number, factors: FactorContribution[]): Promise<Explanation> {
  const facts = factors
    .slice(0, 6)
    .map(f => `- ${f.label}: ${f.display} (effect on risk: ${f.contribution > 0 ? "+" : ""}${f.contribution})`)
    .join("\n");
  const prompt = `You explain a credit-risk model's output to a loan applicant and a lender.
Model result: ${category} risk, estimated probability of default ${(pd * 100).toFixed(1)}%.
Factor contributions (log-odds; positive raises risk, negative lowers it), largest first:
${facts}

Write at most 2 short sentences in plain English. Mention the 2–3 most influential factors and their direction.
Only use the facts above. Do not give financial advice, do not mention any protected attribute, no markdown.`;

  const text = (await viaGroq(prompt)) ?? (await viaGemini(prompt));
  return text ?? { text: templateExplanation(category, pd, factors), source: "template" };
}

async function viaGroq(prompt: string): Promise<Explanation | null> {
  const key = process.env.GROQ_API_KEY || process.env.GPT_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_completion_tokens: 400,
        reasoning_effort: "low",
        include_reasoning: false,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text: string | undefined = data?.choices?.[0]?.message?.content?.trim();
    return text ? { text, source: "groq" } : null;
  } catch {
    return null;
  }
}

async function viaGemini(prompt: string): Promise<Explanation | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 160 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text: string | undefined = data?.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text ?? "")
      .join("")
      .trim();
    return text ? { text, source: "gemini" } : null;
  } catch {
    return null;
  }
}
