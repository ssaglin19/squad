import { test } from "node:test";
import assert from "node:assert/strict";
import { route, checkEvidence, deliverable, sweep } from "../runtime/router.mjs";

const gate = { min_severity: 70, min_confidence: 0.6 };

test("matrix has four distinct destinations", () => {
  assert.equal(route({ severity: 90, confidence: 1.0 }, gate), "deliver");
  assert.equal(route({ severity: 90, confidence: 0.4 }, gate), "review");
  assert.equal(route({ severity: 50, confidence: 1.0 }, gate), "sheet");
  assert.equal(route({ severity: 50, confidence: 0.4 }, gate), "drop");
});

test("fabricated evidence demotes to review, never drops", () => {
  const f = { severity: 90, confidence: 1.0, observed: "h1", evidence_excerpt: "<title>x</title>" };
  assert.equal(deliverable(f, gate, "<html><title>x</title></html>").dest, "review");
});

test("absence needs an expected value", () => {
  assert.equal(checkEvidence({ observed: "", evidence_excerpt: "<head>" }, "<head>").ok, false);
  assert.equal(checkEvidence({ observed: "", expected: "one h1", evidence_excerpt: "<head>" }, "<head>").ok, true);
});

test("verbatim pass", () => {
  const f = { observed: "No h1", evidence_excerpt: "<body>No h1</body>" };
  assert.equal(checkEvidence(f, "<body>No h1</body>").ok, true);
});

test("sweep retires at kill criteria and at two extensions", () => {
  assert.equal(sweep({ kill_criteria: "they publish prices" }, {}, () => true, () => true).action, "retire");
  assert.equal(sweep({ extensions: 2 }, {}, () => false, () => true).action, "retire");
  assert.equal(sweep({ extensions: 1 }, {}, () => false, () => true).action, "extend");
  assert.equal(sweep({ extensions: 0 }, {}, () => false, () => true).action, "reaffirm");
});
