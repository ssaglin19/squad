import { test } from "node:test";
import assert from "node:assert/strict";
import { gateTicket } from "./support.mjs";

const ticket = { id: "t1", subject: "Export", body: "need csv", history_count: 0 };
const out = (overrides = {}) => ({
  ticket_id: "t1", reply: "Use the export button.", citations: [], escalate: false,
  escalation_reason: null, confidence: 0.75, severity: 50, gaps: [], ...overrides,
});

test("missing citation escalates", () => {
  const r = gateTicket(out(), ticket);
  assert.equal(r.escalate, true);
  assert.equal(r.reply, null);
  assert.ok(r.escalation_reason.includes("no_citation"));
  assert.equal(r.confidence, 0.4);
});

test("citation outside retrieval set escalates", () => {
  const r = gateTicket(out({ citations: [{ doc_id: "made-up", quote: "x" }] }), ticket, new Set(["export"]));
  assert.equal(r.escalate, true);
  assert.ok(r.escalation_reason.includes("cited_unretrieved_doc"));
});

test("allowed citation passes", () => {
  const r = gateTicket(out({ citations: [{ doc_id: "export", quote: "Export a CSV." }] }), ticket, new Set(["export"]));
  assert.equal(r.escalate, false);
  assert.equal(r.reply, "Use the export button.");
  assert.equal(r.confidence, 0.75);
});

test("empty reply escalates when not already escalated", () => {
  const r = gateTicket(out({ reply: "", citations: [{ doc_id: "export", quote: "x" }] }), ticket, new Set(["export"]));
  assert.equal(r.escalate, true);
  assert.ok(r.escalation_reason.includes("empty_reply"));
});
