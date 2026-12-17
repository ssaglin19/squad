import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregate, weightedMedian, weightedMode } from "./estimate.mjs";

const sig = (v, w) => ({ kind: "x", value: String(v), numeric_value: v, weight: w, source: "https://x.test", accepted: true, reject_reason: null, artifact_hash: "sha256:" + "a".repeat(64) });

test("weighted median resists an outlier", () => {
  assert.equal(weightedMedian([{ value: 39, weight: 1 }, { value: 45, weight: 3 }, { value: 95, weight: 0.5 }]), 45);
});

test("numeric spread sets confidence", () => {
  const out = { branch: "triangulated", signals: [sig(40, 1), sig(45, 1), sig(50, 1)], gaps: [] };
  const r = aggregate(out, "benchmark");
  assert.equal(r.numeric_estimate, 45);
  assert.equal(r.confidence, 0.75);
});

test("wide spread drops to insufficient", () => {
  const out = { branch: "triangulated", signals: [sig(10, 1), sig(50, 1), sig(200, 1)], gaps: [] };
  assert.equal(aggregate(out, "benchmark").confidence, 0.4);
});

test("under three signals is insufficient", () => {
  const out = { branch: "triangulated", signals: [sig(40, 1), sig(45, 1)], gaps: [] };
  assert.equal(aggregate(out, "benchmark").confidence, 0.4);
});

test("categorical uses weighted mode and agreement", () => {
  const s = (v, w) => ({ ...sig(0, w), value: v, numeric_value: null });
  const out = { branch: "triangulated", signals: [s("for devs", 1), s("for devs", 1), s("for teams", 0.5)], gaps: [] };
  const r = aggregate(out, "positioning");
  assert.equal(r.label_estimate, "for devs");
  assert.equal(r.confidence, 1.0);
});

test("direct branch never triangulates", () => {
  const r = aggregate({ branch: "direct", direct_value: "$49", signals: [], gaps: [] }, "pricing");
  assert.equal(r.signals.length, 0);
  assert.equal(r.confidence, 1.0);
});
