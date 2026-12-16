import { test } from "node:test";
import assert from "node:assert/strict";
import { applyGroupCap } from "./governor.mjs";

const mk = (c, n) => Array.from({ length: n }, (_, i) => ({ competitor: c, id: `${c}${i}` }));

test("no competitor exceeds the per-group cap", () => {
  const out = applyGroupCap([...mk("a", 10), ...mk("b", 10)], 8, "competitor", 4);
  assert.equal(out.filter((x) => x.competitor === "a").length, 4);
  assert.equal(out.filter((x) => x.competitor === "b").length, 4);
});

test("underfilled groups are backfilled from overflow", () => {
  const out = applyGroupCap([...mk("a", 10), ...mk("b", 1)], 8, "competitor", 4);
  assert.equal(out.length, 8);
  assert.ok(out.filter((x) => x.competitor === "a").length > 4);
});
