import { test } from "node:test";
import assert from "node:assert/strict";
import { indexDoc, search, contextFor, chunk } from "./docs.mjs";

test("chunks by paragraph and caps size", () => {
  const body = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} `.repeat(20)).join("\n\n");
  assert.ok(chunk(body).every((c) => c.length <= 820));
});

test("search returns the right doc first", () => {
  indexDoc({ id: "export", title: "Exporting data", url: "https://docs.test/export", body: "You can export a CSV from the settings page." });
  indexDoc({ id: "billing", title: "Billing", url: "https://docs.test/billing", body: "Invoices are issued monthly." });
  const hits = search("how do I export a csv");
  assert.equal(hits[0].doc_id, "export");
});

test("contextFor returns one entry per doc", () => {
  const ctx = contextFor({ subject: "Export", body: "need a csv" });
  assert.equal(new Set(ctx.map((c) => c.id)).size, ctx.length);
  assert.ok(ctx[0].excerpt);
});
