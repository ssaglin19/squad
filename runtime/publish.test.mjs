import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { publish, compensate, preflight } from "./publish.mjs";
import { db } from "./db/index.mjs";

const approvalFor = (proposal, channel = "blog") => ({
  proposal_hash: "sha256:" + createHash("sha256").update(JSON.stringify(proposal)).digest("hex"),
  channel,
  decided_by: "owner"
});
const proposal = (label) => ({ body: `hello-${label}-${crypto.randomUUID()}`, applied: false });

test("publishes via the file adapter and records a sent row", async () => {
  const p = proposal("sent");
  const r = await publish(p, approvalFor(p), "blog", "file");
  assert.equal(r.ok, true);
  const row = db().prepare("SELECT state, adapter, rollback, external_id FROM published WHERE idempotency_key=?").get(r.key);
  assert.equal(row.state, "sent");
  assert.equal(row.adapter, "file");
  assert.ok(row.rollback);
  assert.ok(row.external_id);
  assert.deepEqual(JSON.parse(readFileSync(row.external_id, "utf8")), p);
});

test("second publish is refused", async () => {
  const p = proposal("dupe");
  const a = approvalFor(p);
  assert.equal((await publish(p, a, "blog", "file")).ok, true);
  assert.equal((await publish(p, a, "blog", "file")).why, "already_published");
});

test("compensate rolls back a sent item", async () => {
  const p = proposal("rollback");
  const r = await publish(p, approvalFor(p), "blog", "file");
  const row = db().prepare("SELECT external_id FROM published WHERE idempotency_key=?").get(r.key);
  const c = await compensate(r.key);
  assert.equal(c.ok, true);
  assert.equal(c.state, "rolled_back");
  assert.equal(readFileSync(row.external_id, "utf8"), "{}");
  assert.equal((await compensate(r.key)).why, "already_rolled_back");
});
