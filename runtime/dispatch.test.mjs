import { test, before } from "node:test";
import assert from "node:assert/strict";
import { enqueue, pending, claim, finish, downstreamOf, fanOut, engineOf, engineOfContract } from "./dispatch.mjs";
import { db } from "./db/index.mjs";

before(() => db().prepare("DELETE FROM dispatches").run());

const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

test("jobs.json wires rank to watch/audit/estimate", () => {
  assert.ok(downstreamOf("audit").some((j) => j.id === "opportunity-research"));
  assert.ok(downstreamOf("rank").some((j) => j.id === "content-planner"));
});

test("dedupe on job + source ref", () => {
  const ref = `ref-1-${nonce}`;
  const a = enqueue("opportunity-research", "audit", ref, { x: 1 }, 0);
  const b = enqueue("opportunity-research", "audit", ref, { x: 1 }, 0);
  assert.equal(a.enqueued, true);
  assert.equal(b.deduped, true);
});

test("depth ceiling stops cascades", () => {
  assert.equal(enqueue("opportunity-research", "audit", `ref-9-${nonce}`, {}, 4).skipped, "depth");
});

test("claim is exclusive", () => {
  const ref = `claim-${nonce}`;
  enqueue("opportunity-research", "audit", ref, { x: 1 }, 0);
  const row = pending().find((r) => r.source_ref === ref);
  assert.ok(row);
  assert.equal(claim(row.id), true);
  assert.equal(claim(row.id), false);
  finish(row.id);
});

test("engineOf resolves hyphenated job ids", () => {
  assert.equal(engineOf("opportunity-research"), "rank");
  assert.equal(engineOf("findability-writer"), "draft");
  assert.equal(engineOfContract("gap-analyst"), "rank");
});

test("fanOut propagates depth and stops at the ceiling", () => {
  db().prepare("DELETE FROM dispatches").run();
  const n = fanOut("audit", [{ key: `k-${nonce}` }], 0);
  assert.ok(n > 0);
  const rows = db().prepare("SELECT depth FROM dispatches").all();
  assert.ok(rows.every((r) => r.depth === 1));
  assert.equal(fanOut("rank", [{ key: `k2-${nonce}` }], 3), 0);
});
