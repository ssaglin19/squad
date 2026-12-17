import { test, before } from "node:test";
import assert from "node:assert/strict";
import { enqueue, approve, reject, pending, approved } from "./review.mjs";
import { publishApproved } from "./bridge.mjs";
import { db } from "./db/index.mjs";

before(() => db().prepare("DELETE FROM reviews").run());

const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const p1 = { body: `first-${nonce}`, applied: false };
const p2 = { body: `second-${nonce}`, applied: false };

test("pending is not published", async () => {
  const { id } = enqueue(p1, "blog");
  const r = await publishApproved();
  assert.equal(r.published, 0);
  assert.equal(pending().length, 1);
  approve(id, "owner");
});

test("approved is published exactly once", async () => {
  const first = await publishApproved();
  assert.equal(first.published, 1);
  const second = await publishApproved();
  assert.equal(second.published, 0);
  assert.equal(approved().length, 0);
});

test("rejected is never published", async () => {
  const { id } = enqueue(p2, "blog");
  reject(id, "owner", "off-brand");
  const r = await publishApproved();
  assert.equal(r.published, 0);
});

test("duplicate enqueue is deduped", () => {
  const a = enqueue(p2, "blog");
  const b = enqueue(p2, "blog");
  assert.equal(a.id, b.id);
  assert.equal(b.deduped, true);
});
