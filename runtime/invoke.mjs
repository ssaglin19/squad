import { readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_URL = "https://api.openai.com/v1/chat/completions";

function extractJson(text) {
  const trimmed = String(text ?? "").trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const body = fenced ? fenced[1] : trimmed;
  return JSON.parse(body);
}

export function buildMessages(contract, input) {
  const personaPath = join(ROOT, "agents", contract.id, "persona.md");
  const persona = readFileSync(personaPath, "utf8");
  const system = [
    persona.trim(),
    "",
    "## Output contract",
    "Return one JSON value matching this schema exactly. No prose, no markdown fences.",
    JSON.stringify(contract.output, null, 2)
  ].join("\n");

  return [
    { role: "system", content: system },
    { role: "user", content: `Input:\n${JSON.stringify(input, null, 2)}` }
  ];
}

export async function invokeAgent(contract, input, options = {}) {
  const apiKey = options.apiKey ?? process.env.MODEL_API_KEY ?? process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("invokeAgent requires MODEL_API_KEY or OPENAI_API_KEY");

  const url = options.url ?? process.env.MODEL_API_URL ?? DEFAULT_URL;
  const model = options.model ?? process.env.MODEL_NAME ?? "gpt-4o-mini";
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages: buildMessages(contract, input),
      temperature: 0,
      response_format: { type: "json_object" }
    })
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`invokeAgent HTTP ${response.status}: ${detail.slice(0, 300)}`);
  }

  const payload = await response.json();
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("invokeAgent: response contained no message content");
  return extractJson(content);
}

export function makeInvoke(options = {}) {
  return (contract, input) => invokeAgent(contract, input, options);
}

export const invoke = invokeAgent;
