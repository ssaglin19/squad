import { test } from "node:test";
import assert from "node:assert/strict";
import { put, get, index } from "./artifacts.mjs";
import { sweepArtifacts, pinnedFrom } from "./retention.mjs";

const daysAgo = (n) => new Date(Date.now() - n * 864e5);
const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const body = (label) => `<body>${label}-${nonce}</body>`;
const backdate = (hash, n) => {
  const idx = index();
  const key = hash.slice(7);
  idx[key].created_at = daysAgo(n).toISOString();
  idx[key].expires_at = daysAgo(n - 30).toISOString();
  return key;
};

test("expired artifact is archived and still retrievable", () => {
  const b = body("x");
  const h = put(b);
  backdate(h, 31);
  const r = sweepArtifacts();
  assert.equal(r.archived, 1);
  assert.equal(get(h), b);
});

test("pinned artifact survives expiry", () => {
  const h = put(body("pinned"));
  backdate(h, 60);
  const r = sweepArtifacts({ pinned: pinnedFrom([{ artifact_hash: h }]) });
  assert.equal(r.pinnedSkipped, 1);
  assert.equal(index()[h.slice(7)].state, "live");
});

test("archived artifact is deleted after the delete window", () => {
  const h = put(body("gone"));
  backdate(h, 200);
  sweepArtifacts();
  const key = h.slice(7);
  index()[key].archived_at = daysAgo(91).toISOString();
  const r = sweepArtifacts();
  assert.equal(r.deleted, 1);
  assert.equal(get(h), null);
});

test("fresh artifact untouched", () => {
  const h = put(body("new"));
  const r = sweepArtifacts();
  assert.equal(index()[h.slice(7)].state, "live");
  assert.equal(r.archived + r.deleted, 0);
});
