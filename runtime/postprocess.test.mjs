import { test } from "node:test";
import assert from "node:assert/strict";
import { POSTPROCESS } from "./postprocess.mjs";

test("rank enforces capacity and drops unsourced items", () => {
  const out = {
    items: [
      { key: "a", impact: 90, effort: "S", from_finding_ids: ["f1"] },
      { key: "b", impact: 80, effort: "S", from_finding_ids: [] },
      { key: "c", impact: 70, effort: "S", from_finding_ids: ["f2"] },
    ],
    cut: 0, gaps: [],
  };
  const r = POSTPROCESS.rank(out, {}, { capacity: 5, in_flight: [] });
  assert.deepEqual(r.items.map((i) => i.key), ["a", "c"]);
  assert.equal(r.cut, 1);
  assert.ok(r.gaps.some((g) => g.includes("dropped unsourced item: b")));
});

test("rank honours in_flight", () => {
  const out = { items: [{ key: "a", impact: 90, effort: "S", from_finding_ids: ["f1"] }], cut: 0, gaps: [] };
  const r = POSTPROCESS.rank(out, {}, { capacity: 5, in_flight: ["a"] });
  assert.equal(r.items.length, 0);
});

test("draft drops unsourced facts and keeps opinions", () => {
  const out = {
    claims: [
      { text: "ships in 2 days", claim_type: "fact", artifact_hash: null },
      { text: "fastest in category", claim_type: "opinion", artifact_hash: null },
      { text: "price is $49", claim_type: "fact", artifact_hash: "sha256:" + "a".repeat(64) },
    ],
    gaps: [],
  };
  const r = POSTPROCESS.draft(out);
  assert.equal(r.claims.length, 2);
  assert.ok(r.gaps[0].includes("dropped unsourced claim"));
});
