import { test } from "node:test";
import assert from "node:assert/strict";
import { orderItems, validateItems } from "./rank.mjs";

const it = (key, impact, effort) => ({ key, impact, effort, from_finding_ids: ["f1"] });

test("capacity is hard and excess is counted", () => {
  const r = orderItems([it("a", 90, "S"), it("b", 80, "S"), it("c", 70, "S")], { capacity: 2 });
  assert.equal(r.items.length, 2);
  assert.equal(r.cut, 1);
});

test("effort discounts impact", () => {
  const r = orderItems([it("big", 90, "L"), it("small", 50, "S")], { capacity: 5 });
  assert.equal(r.items[0].key, "small");
});

test("in-flight work is not re-planned", () => {
  const r = orderItems([it("a", 90, "S"), it("b", 80, "S")], { capacity: 5, inFlight: ["a"] });
  assert.deepEqual(r.items.map((x) => x.key), ["b"]);
});

test("items without a source finding are flagged", () => {
  assert.deepEqual(validateItems([{ key: "x", from_finding_ids: [] }, it("y", 10, "S")]), ["x"]);
});
