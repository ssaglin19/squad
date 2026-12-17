import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { sweepAll } from "./sweeper.mjs";
import { db } from "./db/index.mjs";
import { opportunities } from "./store.mjs";

const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const id = (name) => `${name}-${nonce}`;
const add = (name, { review_by, created_at, extensions = 0 }) => {
  const oid = id(name);
  opportunities.upsert({ id: oid, competitor: "c", review_by, created_at, extensions });
  return oid;
};
const row = (oid) => db().prepare("SELECT state, extensions, review_by FROM opportunities WHERE id=?").get(oid);

beforeEach(() => db().prepare("DELETE FROM opportunities").run());

test("unrefetchable opportunity retires", async () => {
  const oid = add("o1", { review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z" });
  const { results } = await sweepAll(async () => null, () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "retire");
  assert.equal(results[0].reason, "unrefetchable");
  assert.equal(row(oid).state, "retired");
});

test("extension lifetime is capped at 45 days from creation", async () => {
  const created = new Date("2026-01-01T00:00:00Z");
  const now = new Date("2026-02-20T00:00:00Z");
  const oid = add("o2", { review_by: "2026-02-19T00:00:00Z", created_at: created.toISOString(), extensions: 0 });
  const { results } = await sweepAll(async () => ({}), () => false, () => false, now);
  const expected = new Date(created.getTime() + 45 * 864e5);
  assert.equal(results[0].action, "extend");
  assert.equal(results[0].review_by, expected.toISOString());
  assert.equal(row(oid).extensions, 1);
});

test("future review_by is skipped", async () => {
  const oid = add("o3", { review_by: "2026-01-03T00:00:00Z", created_at: "2026-01-01T00:00:00Z" });
  const { results } = await sweepAll(async () => ({}), () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results.length, 0);
  assert.equal(row(oid).state, "open");
});

test("opportunity past review_by retires when kill criteria are met", async () => {
  const oid = add("o4", { review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z" });
  const { results } = await sweepAll(async () => ({}), () => true, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "retire");
  assert.equal(results[0].reason, "kill_criteria_met");
  assert.equal(row(oid).state, "retired");
});

test("opportunity past review_by reaffirms when it still holds", async () => {
  const oid = add("o5", { review_by: "2026-01-01T00:00:00Z", created_at: "2025-12-01T00:00:00Z", extensions: 0 });
  const { results } = await sweepAll(async () => ({}), () => false, () => true, new Date("2026-01-02T00:00:00Z"));
  assert.equal(results[0].action, "reaffirm");
  assert.equal(row(oid).state, "open");
});
