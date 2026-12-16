import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "./run.mjs";
import { put } from "./artifacts.mjs";

const contract = {
  id: "gap-test", model_class: "extract", priority: 1,
  credits: { per_run_max: 100, per_day_max: 100 },
  gate: { min_severity: 70, min_confidence: 0.6, max_review: 10, max_per_competitor: 2 },
  retry: { max: 0 },
  delivery: { channel: "slack:#x" },
  output: { type: "object", required: ["opportunities"], properties: {
    opportunities: { type: "array", maxItems: 4, items: { type: "object",
      required: ["competitor", "severity", "confidence", "observed", "evidence_excerpt", "artifact_hash"],
      properties: {
        competitor: { type: "string" }, severity: { type: "integer", minimum: 0, maximum: 100 },
        confidence: { type: "number", enum: [0.6] }, observed: { type: "string" },
        evidence_excerpt: { type: "string" }, artifact_hash: { type: "string" }
      } } } } }
};

test("run applies per-competitor cap and backfills remainder", async () => {
  const hash = put("<body>shared</body>");
  const mk = (competitor) => ({ competitor, severity: 90, confidence: 0.6, observed: "shared", evidence_excerpt: "<body>shared</body>", artifact_hash: hash });
  const calls = [];
  const r = await run(contract, {}, async () => ({ opportunities: [
    ...["a", "a", "a"].map((c) => mk(c)),
    mk("b")
  ] }), { dry: true, adapters: { slack: async (items) => calls.push(items) } });
  assert.equal(r.summary.delivered, 4);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].map((x) => x.competitor).sort(), ["a", "a", "a", "b"]);
});
