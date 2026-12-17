import { test } from "node:test";
import assert from "node:assert/strict";
import { put, get } from "./artifacts.mjs";
import { sweepArtifacts, pinnedFrom } from "./retention.mjs";
import { db } from "./db/index.mjs";

const backdate = (hash, n) => {
  db().prepare("UPDATE artifacts SET created_at=?, expires_at=? WHERE hash=?")
    .run(new Date(Date.now() - n * 864e5).toISOString(), new Date(Date.now() - (n - 30) * 864e5).toISOString(), hash);
};

test("expired artifact archived, still readable", () => {
  const h = put(`<body>${crypto.randomUUID()}</body>`);
  backdate(h, 31);
  sweepArtifacts();
  assert.ok(get(h));
});

test("pinned artifact survives", () => {
  const h = put(`<body>${crypto.randomUUID()}</body>`);
  backdate(h, 60);
  const r = sweepArtifacts({ pinned: pinnedFrom([{ artifact_hash: h }]) });
  assert.equal(r.pinnedSkipped, 1);
});

test("archived deleted after delete window", () => {
  const h = put(`<body>${crypto.randomUUID()}</body>`);
  backdate(h, 200);
  sweepArtifacts();
  db().prepare("UPDATE artifacts SET archived_at=? WHERE hash=?").run(new Date(Date.now() - 91 * 864e5).toISOString(), h);
  sweepArtifacts();
  assert.equal(get(h), null);
});
