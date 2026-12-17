import { readFileSync } from "node:fs";

const BASE = process.env.MODEL_BASE_URL;
const KEY = process.env.MODEL_API_KEY;
const MODEL = {
  extract: process.env.MODEL_EXTRACT,
  judge: process.env.MODEL_JUDGE,
  synthesise: process.env.MODEL_SYNTHESISE,
};
const TIMEOUT_MS = Number(process.env.MODEL_TIMEOUT_MS ?? 120_000);
const TRANSPORT_RETRIES = 2;

export function assertModels() {
  const missing = Object.entries(MODEL).filter(([, v]) => !v).map(([k]) => `MODEL_${k.toUpperCase()}`);
  if (!BASE) missing.push("MODEL_BASE_URL");
  if (!KEY) missing.push("MODEL_API_KEY");
  if (missing.length) throw new Error(`missing env: ${missing.join(", ")}`);
}

const stripFences = (s) => s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

const RETRYABLE = (status) => status === 429 || status >= 500;

export async function invoke(contract, input) {
  assertModels();
  const model = MODEL[contract.model_class];
  if (!model) throw new Error(`no model mapped for class ${contract.model_class}`);

  const persona = readFileSync(`agents/${contract.id}/persona.md`, "utf8");
  const body = {
    model,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: `${persona}\n\nRespond with JSON only, matching this schema exactly:\n${JSON.stringify(contract.output)}` },
      { role: "user", content: JSON.stringify(input) },
    ],
  };

  let lastErr;
  for (let attempt = 0; attempt <= TRANSPORT_RETRIES; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt === 1 ? 1000 : 4000));
    let res;
    try {
      res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) { lastErr = e; continue; }

    if (!res.ok) {
      lastErr = new Error(`http ${res.status}: ${(await res.text()).slice(0, 200)}`);
      if (RETRYABLE(res.status)) continue;
      throw lastErr;
    }

    const json = await res.json();
    const text = json.choices?.[0]?.message?.content ?? "";
    return { data: JSON.parse(stripFences(text)), tokens: json.usage?.total_tokens ?? null };
  }
  throw lastErr;
}

export const invokeAgent = invoke;
