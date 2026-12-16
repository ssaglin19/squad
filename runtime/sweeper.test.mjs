import { test } from "node:test";
import assert from "node:assert/strict";
import { sweepAll } from "./sweeper.mjs";

const makeStore = (opps) => {
  const applied = [];
  return {
    applied,
    async open() { return opps; },
    async apply(id, decision) { applied.push({ id, decision }); }
  };
};

test("unrefetchable opportunity retires", async () => {
  const opp = { id: "o1", review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z" };
  const store = makeStore([opp]);
  const { results } = await sweepAll(store, async () => null, () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "retire");
  assert.equal(results[0].reason, "unrefetchable");
});

test("extension lifetime is capped at 45 days from creation", async () => {
  const created = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-02-20T00:00:00Z");
  const opp = { id: "o2", review_by: "2026-02-19T00:00:00Z", created_at: created.toISOString(), extensions: 0 };
  const store = makeStore([opp]);
  const { results } = await sweepAll(store, async () => ({}), () => false, () => false, now);
  const expected = new Date(created.getTime() + 45 * 864e5);
  assert.equal(results[0].action, "extend");
  assert.equal(results[0].review_by, expected.toISOString());
});

test("future review_by is skipped", async () => {
  const opp = { id: "o3", review_by: "2026-01-03T00:00:00Z", created_at: "2026-01-01T00:00:00Z" };
  const store = makeStore([opp]);
  const { results } = await sweepAll(store, async () => ({}), () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results.length, 0);
  assert.equal(store.applied.length, 0);
});

test("opportunity past review_by retires when kill criteria are met", async () => {
  const opp = { id: "o4", review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z" };
  const store = makeStore([opp]);
  const { results } = await sweepAll(store, async () => ({}), () => true, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "retire");
  assert.equal(results[0].reason, "kill_criteria_met");
  assert.equal(store.applied.length, 1);
});

test("opportunity past review_by reaffirms when it still holds", async () => {
  const opp = { id: "o5", review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z", extensions: 0 };
  const store = makeStore([opp]);
  const { results } = await sweepAll(store, async () => ({}), () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "reaffirm");
  assert.equal(store.applied.length, 1);
});
