import { test } from "node:test";
import assert from "node:assert/strict";
import { seedJob, slotRef, defaultPayload } from "./seed.mjs";
import { db } from "./db/index.mjs";
import { contractForJob, applyOverrides, jobConfig } from "./dispatch.mjs";

const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const clean = () => db().prepare("DELETE FROM dispatches WHERE source_ref LIKE ?").run(`${nonce}%`);

test("seedJob enqueues once and dedupes the same ref", () => {
  clean();
  const ref = `${nonce}-pricing`;
  const a = seedJob("pricing", { ref });
  const b = seedJob("pricing", { ref });
  assert.equal(a.enqueued, true);
  assert.equal(b.deduped, true);
  const row = db().prepare("SELECT * FROM dispatches WHERE job=? AND source_ref=?").get("pricing", ref);
  assert.equal(JSON.parse(row.payload).job, "pricing");
});

test("seedJob rejects unknown jobs", () => {
  assert.equal(seedJob("nope-xyz", { ref: `${nonce}-x` }).skipped, "unknown_job");
});

test("slotRef buckets daily and hourly cadences", () => {
  const now = new Date("2026-12-17T08:04:00Z");
  assert.equal(slotRef({ id: "pricing", cadence: "0 8 * * 1" }, now), "pricing:2026-12-17");
  assert.equal(slotRef({ id: "watcher", cadence: "0 * * * *" }, now), "watcher:2026-12-17T08");
});

test("defaultPayload carries the job id and estimate target context", () => {
  const p = defaultPayload(jobConfig("pricing"));
  assert.equal(p.job, "pricing");
  assert.ok(p.subject);
  assert.ok(p.target);
  assert.ok(Array.isArray(p.signals));
});

test("per-job overrides deep-merge without mutating base", () => {
  const base = { id: "e", gate: { min_severity: 0, min_confidence: 0.5, max_review: 10 }, credits: { per_run_max: 60, per_day_max: 120 }, delivery: { channel: "sheet:estimates", approval_required: false } };
  const r = applyOverrides(base, { gate: { min_severity: 50 }, credits: { per_day_max: 60 }, delivery: { channel: "sheet:pricing" } });
  assert.equal(r.gate.min_severity, 50);
  assert.equal(r.gate.min_confidence, 0.5);
  assert.equal(r.credits.per_run_max, 60);
  assert.equal(r.credits.per_day_max, 60);
  assert.equal(r.delivery.approval_required, false);
  assert.equal(base.gate.min_severity, 0);
  assert.throws(() => applyOverrides(base, { output: {} }), /override not allowed/);
});

test("contractForJob applies pricing overrides only to the pricing job", () => {
  const pricing = contractForJob("pricing");
  const positioning = contractForJob("positioning");
  assert.equal(pricing.gate.min_severity, 50);
  assert.equal(pricing.credits.per_day_max, 60);
  assert.equal(pricing.delivery.channel, "sheet:pricing");
  assert.equal(positioning.gate.min_severity, 0);
  assert.equal(positioning.credits.per_day_max, 120);
});
