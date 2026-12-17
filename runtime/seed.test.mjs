import { test } from "node:test";
import assert from "node:assert/strict";
import { seedJob, slotRef, defaultPayloads, defaultPayload } from "./seed.mjs";
import { db } from "./db/index.mjs";
import { contractForJob, applyOverrides, jobConfig } from "./dispatch.mjs";
import { snapshots } from "./store.mjs";

const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const clean = () => db().prepare("DELETE FROM dispatches WHERE source_ref LIKE ?").run(`${nonce}%`);

test("seedJob enqueues pricing once per competitor and dedupes the same ref", () => {
  clean();
  snapshots.set("https://competitor-a.example", {
    pricing: { value: "$49/mo", confidence: 1.0, observed: "$49/mo", evidence_excerpt: "$49/mo", source: "https://competitor-a.example/pricing", artifact_hash: "sha256:" + "a".repeat(64), fetched_at: new Date().toISOString() },
    positioning: { value: "for teams", confidence: 1.0, observed: "for teams", evidence_excerpt: "for teams", source: "https://competitor-a.example", artifact_hash: "sha256:" + "b".repeat(64), fetched_at: new Date().toISOString() }
  });
  const ref = `${nonce}-pricing`;
  const a = seedJob("pricing", { ref });
  const b = seedJob("pricing", { ref });
  assert.equal(a.enqueued, true);
  assert.equal(b.deduped, true);
  assert.equal(a.rows.length, 2);
  const rows = db().prepare("SELECT * FROM dispatches WHERE job=? AND source_ref LIKE ?").all("pricing", `${ref}%`);
  assert.equal(rows.length, 2);
  const payloads = rows.map((r) => JSON.parse(r.payload));
  assert.ok(payloads.some((p) => p.subject === "https://competitor-a.example" && p.signals.length === 1));
  assert.ok(payloads.find((p) => p.subject === "https://competitor-a.example").signals.every((s) => s.kind === "pricing" || s.kind === "tier"));
  assert.ok(payloads.every((p) => p.subject !== "https://example.com"));
});

test("seedJob rejects unknown jobs and non-dispatchable publish", () => {
  assert.equal(seedJob("nope-xyz", { ref: `${nonce}-x` }).skipped, "unknown_job");
  assert.equal(seedJob("publisher", { ref: `${nonce}-p` }).skipped, "not_dispatchable");
});

test("watch jobs resolve to the watcher contract", () => {
  assert.equal(contractForJob("watcher").id, "watcher");
  assert.equal(contractForJob("rivals").id, "watcher");
});

test("slotRef buckets daily and hourly cadences", () => {
  const now = new Date("2026-12-17T08:04:00Z");
  assert.equal(slotRef({ id: "pricing", cadence: "0 8 * * 1" }, now), "pricing:2026-12-17");
  assert.equal(slotRef({ id: "watcher", cadence: "0 * * * *" }, now), "watcher:2026-12-17T08");
});

test("defaultPayloads carries the job id and estimate target context", () => {
  const payloads = defaultPayloads(jobConfig("pricing"));
  assert.equal(payloads.length, 2);
  assert.ok(payloads.every((p) => p.job === "pricing"));
  assert.ok(payloads.every((p) => p.target));
  const p = defaultPayload(jobConfig("pricing"));
  assert.equal(p.job, "pricing");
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
