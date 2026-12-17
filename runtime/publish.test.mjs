import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { preflight, publish } from "./publish.mjs";

const proposal = { body: "hello", applied: false };
const proposalHash = "sha256:" + createHash("sha256").update(JSON.stringify(proposal)).digest("hex");
const approval = { proposal_hash: null, channel: "blog", decided_by: "owner" };

test("refuses without approval", () => {
  assert.equal(preflight(proposal, null, "blog").why, "no_approval");
});

test("refuses approval bound to different content", () => {
  const stale = { ...approval, proposal_hash: "sha256:" + "0".repeat(64) };
  assert.equal(preflight(proposal, stale, "blog").why, "approval_stale");
});

test("refuses channel mismatch", () => {
  const a = { ...approval, proposal_hash: proposalHash, channel: "x" };
  assert.equal(preflight(proposal, a, "blog").why, "channel_mismatch");
});
