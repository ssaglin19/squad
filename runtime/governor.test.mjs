import { test } from "node:test";
import assert from "node:assert/strict";
import { settle, recordAck, admit } from "./governor.mjs";

const uid = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

test("three consecutive 2x overruns suspend the agent", () => {
  const agent = { id: uid("suspend") };

  assert.equal(settle(agent, 10, 25).suspended, false);
  assert.equal(settle(agent, 10, 25).suspended, false);
  assert.equal(settle(agent, 10, 25).suspended, true);

  const admitted = admit({
    ...agent,
    model_class: "extract",
    priority: 1,
    credits: { per_run_max: 100 }
  }, 10);
  assert.equal(admitted.ok, false);
  assert.equal(admitted.why, "suspended");
});

test("five silent days switch an agent to digest mode", () => {
  const id = uid("digest");

  for (let i = 0; i < 4; i++) {
    assert.equal(recordAck(id, false), "stream");
  }
  assert.equal(recordAck(id, false), "digest");
  assert.equal(recordAck(id, true), "stream");
});
