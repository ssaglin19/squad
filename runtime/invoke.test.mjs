import { test, mock } from "node:test";
import assert from "node:assert/strict";

process.env.MODEL_BASE_URL = "https://x.test/v1";
process.env.MODEL_API_KEY = "k";
process.env.MODEL_EXTRACT = "cheap";
process.env.MODEL_JUDGE = "mid";
process.env.MODEL_SYNTHESISE = "top";

const { invoke } = await import("./invoke.mjs");

const contract = { id: "audit", model_class: "extract", output: { type: "object" } };

test("uses the model mapped to the class", async () => {
  let sent;
  mock.method(globalThis, "fetch", async (_u, o) => {
    sent = JSON.parse(o.body);
    return { ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }], usage: { total_tokens: 7 } }) };
  });
  const r = await invoke(contract, {});
  assert.equal(sent.model, "cheap");
  assert.equal(r.tokens, 7);
});

test("strips code fences", async () => {
  mock.method(globalThis, "fetch", async () => ({
    ok: true, json: async () => ({ choices: [{ message: { content: "```json\n{\"a\":1}\n```" } }] }),
  }));
  assert.deepEqual((await invoke(contract, {})).data, { a: 1 });
});

test("retries 429 then succeeds", async () => {
  let n = 0;
  mock.method(globalThis, "fetch", async () => {
    n++;
    if (n === 1) return { ok: false, status: 429, text: async () => "slow down" };
    return { ok: true, json: async () => ({ choices: [{ message: { content: "{}" } }] }) };
  });
  assert.deepEqual((await invoke(contract, {})).data, {});
  assert.equal(n, 2);
});

test("throws on 400 without retry", async () => {
  let n = 0;
  mock.method(globalThis, "fetch", async () => { n++; return { ok: false, status: 400, text: async () => "bad" }; });
  await assert.rejects(() => invoke(contract, {}));
  assert.equal(n, 1);
});
