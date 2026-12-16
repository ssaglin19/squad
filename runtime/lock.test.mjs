import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdirSync } from "node:fs";
import { acquire, release } from "./lock.mjs";

const uid = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

test("second acquire is locked and release frees it", () => {
  const id = uid("lock");
  const first = acquire(id);
  assert.equal(first.ok, true);

  const second = acquire(id);
  assert.equal(second.ok, false);
  assert.equal(second.held.pid, process.pid);

  release(id);
  assert.equal(acquire(id).ok, true);
  release(id);
});

test("stale lock is taken over", () => {
  const id = uid("stale");
  mkdirSync(".locks", { recursive: true });
  writeFileSync(`.locks/${id}.lock`, JSON.stringify({ pid: 999999, at: Date.now() - 21 * 60_000 }));

  assert.equal(acquire(id).ok, true);
  release(id);
});
