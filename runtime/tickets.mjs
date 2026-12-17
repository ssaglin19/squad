import { createHash } from "node:crypto";
import { db } from "./db/index.mjs";
import { enqueue } from "./dispatch.mjs";

const REQUIRED = ["subject", "body", "channel"];

export function ingest(lines) {
  const accepted = [];
  const rejected = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let t;
    try { t = JSON.parse(line); } catch { rejected.push({ why: "unparseable" }); continue; }
    const missing = REQUIRED.filter((k) => !t[k]);
    if (missing.length) { rejected.push({ why: `missing ${missing.join(",")}` }); continue; }
    const id = t.id ?? "t:" + createHash("sha256").update(t.subject + t.body).digest("hex").slice(0, 16);
    const r = db().prepare(`INSERT OR IGNORE INTO tickets(id,subject,body,channel,history_count,received_at)
      VALUES(?,?,?,?,?,?)`).run(id, t.subject, t.body, t.channel, t.history_count ?? 0, new Date().toISOString());
    if (r.changes === 1) {
      enqueue("answer", "support", id, { ticket: { id, ...t, history_count: t.history_count ?? 0 } }, 0);
      accepted.push(id);
    }
  }
  return { accepted: accepted.length, rejected };
}

export const pending = () => db().prepare("SELECT * FROM tickets WHERE state='pending' ORDER BY received_at").all();
export const resolve = (id) => db().prepare("UPDATE tickets SET state='resolved' WHERE id=?").run(id);
