import { createHash } from "node:crypto";
import { db, tx } from "./db/index.mjs";
import { log } from "./log.mjs";
import { adapter } from "./adapters.mjs";

const hashOf = (p) => "sha256:" + createHash("sha256").update(JSON.stringify(p)).digest("hex");

export function preflight(proposal, approval, channel) {
  if (proposal.applied) return { ok: false, why: "already_applied" };
  if (!approval) return { ok: false, why: "no_approval" };
  if (approval.proposal_hash !== hashOf(proposal)) return { ok: false, why: "approval_stale" };
  if (approval.channel !== channel) return { ok: false, why: "channel_mismatch" };
  if (db().prepare("SELECT 1 FROM published WHERE idempotency_key=?").get(`${hashOf(proposal)}:${channel}`))
    return { ok: false, why: "already_published" };
  return { ok: true };
}

export async function publish(proposal, approval, channel, adapterName = "file") {
  const pre = preflight(proposal, approval, channel);
  if (!pre.ok) { log("publish", "warn", "refused", { why: pre.why }); return pre; }

  const key = `${hashOf(proposal)}:${channel}`;
  const act = adapter(adapterName);

  let token;
  try { token = await act.recordRollback(proposal, channel); }
  catch (e) { log("publish", "error", "rollback_unavailable", { err: e.message }); return { ok: false, why: "no_rollback" }; }

  tx((d) => d.prepare(`INSERT INTO published(idempotency_key,proposal_hash,channel,adapter,state,rollback,at,approved_by)
    VALUES(?,?,?,?,'pending',?,?,?)`).run(key, hashOf(proposal), channel, adapterName,
    JSON.stringify(token), new Date().toISOString(), approval.decided_by));

  let external;
  try { external = await act.send(proposal, channel, token); }
  catch (e) {
    db().prepare("UPDATE published SET state='failed' WHERE idempotency_key=?").run(key);
    log("publish", "error", "send_failed", { err: e.message });
    return { ok: false, why: "send_failed", key, rollback: token };
  }

  db().prepare("UPDATE published SET state='sent', external_id=? WHERE idempotency_key=?").run(external?.id ?? null, key);
  log("publish", "info", "published", { channel, external: external?.id });
  return { ok: true, key, external };
}

export async function compensate(key) {
  const row = db().prepare("SELECT * FROM published WHERE idempotency_key=?").get(key);
  if (!row) return { ok: false, why: "not_found" };
  if (row.state === "rolled_back") return { ok: false, why: "already_rolled_back" };
  const act = adapter(row.adapter);
  const r = await act.rollback(JSON.parse(row.rollback));
  if (r.ok) db().prepare("UPDATE published SET state='rolled_back' WHERE idempotency_key=?").run(key);
  return { ok: r.ok, state: r.ok ? "rolled_back" : row.state };
}
