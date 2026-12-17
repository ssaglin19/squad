import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { run } from "./run.mjs";

const base = JSON.parse(readFileSync(new URL("../agents/rank/contract.json", import.meta.url), "utf8"));
let seq = 0;
const contract = () => ({
  ...base,
  id: `rank-scope-${Date.now()}-${seq++}`,
  priority: 1,
  model_class: "extract",
  credits: { per_run_max: 1000, per_day_max: 1000 },
  retry: { max: 0 },
  delivery: { ...base.delivery, scope: "run" },
});

const plan = (overrides = {}) => ({
  job: "marketing",
  branch: "plan",
  items: [{ key: "a", title: "Do the thing", why: "Because", from_finding_ids: ["f1"], effort: "S", impact: 90, owner_role: "growth", due_by: null }],
  answer: null,
  citations: [],
  cut: 0,
  gaps: [],
  severity: 80,
  confidence: 0.75,
  ...overrides,
});

test("rank plan is delivered as one whole output", async () => {
  const calls = [];
  const c = contract();
  const r = await run(c, { job: "marketing", findings: [], in_flight: [], capacity: 1 }, async () => plan(), {
    dry: true,
    adapters: { review: async (items) => calls.push(items) }
  });
  assert.equal(r.summary.delivered, 1);
  assert.equal(r.summary.review, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].branch, "plan");
});

test("answer without citation is routed to review, not dropped", async () => {
  const calls = [];
  const c = contract();
  const r = await run(c, { job: "vyera", findings: [], in_flight: [], capacity: 1, question: "why?" }, async () => plan({
    job: "vyera", branch: "answer", items: [], answer: "Because.", citations: []
  }), {
    dry: true,
    adapters: { review: async (items) => calls.push(items) }
  });
  assert.equal(r.summary.review, 1);
  assert.equal(r.summary.delivered, 0);
  assert.equal(calls.length, 1);
});
