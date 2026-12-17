import { test } from "node:test";
import assert from "node:assert/strict";
import { ingest } from "./intake.mjs";
import { intake } from "../runtime/store.mjs";

const good = JSON.stringify({ url: "https://a.test/1", source: "trade", published_at: new Date().toISOString(), title: "t", body: "b" });

test("accepts valid and dedupes by url", () => {
  ingest([good, good]);
  assert.equal(intake.pending().filter((i) => i.url === "https://a.test/1").length, 1);
});

test("rejects missing fields and bad json", () => {
  const r = ingest(["{", JSON.stringify({ url: "https://b.test" })]);
  assert.equal(r.accepted, 0);
  assert.equal(r.rejected.length, 2);
});
