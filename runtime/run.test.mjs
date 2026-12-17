import { test } from "node:test";
import assert from "node:assert/strict";
import { run } from "./run.mjs";
import { put, get } from "./artifacts.mjs";
import { db } from "./db/index.mjs";

const contract = {
  id: "t", model_class: "extract", priority: 1,
  credits: { per_run_max: 100, per_day_max: 100 },
  gate: { min_severity: 70, min_confidence: 0.6, max_review: 2 },
  retry: { max: 1, on: ["schema_invalid"] },
  delivery: { channel: "slack:#x" },
  output: {
    type: "object",
    required: ["findings"],
    properties: {
      findings: {
        type: "array",
        maxItems: 5,
        items: {
          type: "object",
          required: ["severity", "confidence", "observed", "evidence_excerpt", "artifact_hash"],
          properties: {
            severity: { type: "integer", minimum: 0, maximum: 100 },
            confidence: { type: "number", enum: [0.4, 0.6] },
            observed: { type: "string" },
            evidence_excerpt: { type: "string" },
            artifact_hash: { type: "string" }
          }
        }
      }
    }
  },
};

const slackSpy = () => {
  const calls = [];
  return { calls, adapters: { slack: async (items) => { calls.push(items); } } };
};

test("schema failure retries then drops", async () => {
  let calls = 0;
  const { calls: delivered, adapters } = slackSpy();
  const r = await run(contract, {}, async () => { calls++; return { findings: [{ severity: 90 }] }; }, { dry: true, adapters });
  assert.equal(calls, 2);
  assert.equal(r.dropped, "schema_invalid");
  assert.deepEqual(delivered, []);
});

test("good output routes and delivers", async () => {
  const hash = put("<body>No h1</body>");
  const { calls, adapters } = slackSpy();
  const r = await run(contract, {}, async () => ({ findings: [
    { severity: 90, confidence: 0.6, observed: "No h1", evidence_excerpt: "<body>No h1</body>", artifact_hash: hash },
    { severity: 50, confidence: 0.6, observed: "No h1", evidence_excerpt: "<body>No h1</body>", artifact_hash: hash },
  ] }), { dry: true, adapters });
  assert.equal(r.summary.delivered, 1);
  assert.equal(r.summary.sheet, 1);
  assert.equal(calls.length, 1);
});

test("missing artifact demotes to review", async () => {
  const { calls, adapters } = slackSpy();
  const r = await run(contract, {}, async () => ({ findings: [
    { severity: 90, confidence: 0.6, observed: "x", evidence_excerpt: "x", artifact_hash: "sha256:" + "0".repeat(64) },
  ] }), { dry: true, adapters });
  assert.equal(r.summary.review, 1);
  assert.equal(r.summary.delivered, 0);
  assert.deepEqual(calls, []);
});

test("excerpt not in artifact demotes to review", async () => {
  const hash = put("<body>No h1</body>");
  const { calls, adapters } = slackSpy();
  const r = await run(contract, {}, async () => ({ findings: [
    { severity: 90, confidence: 0.6, observed: "No h1", evidence_excerpt: "<div>paraphrased</div>", artifact_hash: hash },
  ] }), { dry: true, adapters });
  assert.equal(r.summary.review, 1);
  assert.equal(r.summary.delivered, 0);
  assert.deepEqual(calls, []);
});

test("observed not in excerpt demotes to review", async () => {
  const hash = put("<body>No h1</body>");
  const { calls, adapters } = slackSpy();
  const r = await run(contract, {}, async () => ({ findings: [
    { severity: 90, confidence: 0.6, observed: "missing heading", evidence_excerpt: "<body>No h1</body>", artifact_hash: hash },
  ] }), { dry: true, adapters });
  assert.equal(r.summary.review, 1);
  assert.equal(r.summary.delivered, 0);
  assert.deepEqual(calls, []);
});

test("BACKFILL=1 suppresses delivery adapters but still records findings", async () => {
  const hash = put(`<body>No h1 ${crypto.randomUUID()}</body>`);
  const body = get(hash);
  const observed = "No h1";
  const { calls, adapters } = slackSpy();
  const before = db().prepare("SELECT COUNT(*) n FROM findings WHERE agent=?").get(contract.id).n;
  process.env.BACKFILL = "1";
  try {
    const r = await run(contract, {}, async () => ({ findings: [
      { severity: 90, confidence: 0.6, observed, evidence_excerpt: body, artifact_hash: hash },
    ] }), { dry: true, adapters });
    assert.equal(r.summary.delivered, 1);
    assert.deepEqual(calls, []);
    const after = db().prepare("SELECT COUNT(*) n FROM findings WHERE agent=?").get(contract.id).n;
    assert.equal(after, before + 1);
  } finally {
    delete process.env.BACKFILL;
  }
});
