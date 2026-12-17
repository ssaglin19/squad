import { createHash } from "node:crypto";
import { db } from "./db/index.mjs";

const hashOf = (p) => "sha256:" + createHash("sha256").update(JSON.stringify(p)).digest("hex");

export function enqueue(proposal, channel) {
  const h = hashOf(proposal);
  const existing = db().prepare("SELECT id FROM reviews WHERE proposal_hash=? AND channel=?").get(h, channel);
  if (existing) return { id: existing.id, deduped: true };
  const r = db().prepare(`INSERT INTO reviews(proposal_hash,channel,proposal,enqueued_at) VALUES(?,?,?,?)`)
    .run(h, channel, JSON.stringify(proposal), new Date().toISOString());
  return { id: Number(r.lastInsertRowid), deduped: false };
}

export const pending = () =>
  db().prepare("SELECT id, channel, proposal_hash, enqueued_at FROM reviews WHERE state='pending' ORDER BY id").all();

export function approve(id, by) {
  const r = db().prepare(`UPDATE reviews SET state='approved', decided_by=?, decided_at=? WHERE id=? AND state='pending'`)
    .run(by, new Date().toISOString(), id);
  return r.changes === 1;
}

export function reject(id, by, reason) {
  const r = db().prepare(`UPDATE reviews SET state='rejected', decided_by=?, decided_at=?, reject_reason=? WHERE id=? AND state='pending'`)
    .run(by, new Date().toISOString(), reason, id);
  return r.changes === 1;
}

export const approved = () =>
  db().prepare("SELECT * FROM reviews WHERE state='approved' AND published_key IS NULL ORDER BY id").all();

export const markPublished = (id, key) =>
  db().prepare("UPDATE reviews SET published_key=?, last_error=NULL WHERE id=?").run(key, id);

export const markError = (id, err) =>
  db().prepare("UPDATE reviews SET last_error=? WHERE id=?").run(String(err).slice(0, 300), id);

export function approvalFor(row) {
  return { proposal_hash: row.proposal_hash, channel: row.channel, decided_by: row.decided_by };
}
