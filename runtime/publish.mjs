import { createHash } from "node:crypto";
import { db, tx } from "./db/index.mjs";
import { log } from "./log.mjs";

const hashOf = (proposal) => "sha256:" + createHash("sha256").update(JSON.stringify(proposal)).digest("hex");

export function preflight(proposal, approval, channel) {
  if (proposal.applied) return { ok: false, why: "already_applied" };
  if (!approval) return { ok: false, why: "no_approval" };
  if (approval.proposal_hash !== hashOf(proposal)) return { ok: false, why: "approval_stale" };
  if (approval.channel !== channel) return { ok: false, why: "channel_mismatch" };
  const dup = db().prepare("SELECT 1 FROM published WHERE idempotency_key=?").get(`${hashOf(proposal)}:${channel}`);
  if (dup) return { ok: false, why: "already_published" };
  return { ok: true };
}

export async function publish(proposal, approval, channel, act) {
  const pre = preflight(proposal, approval, channel);
  if (!pre.ok) { log("publish", "warn", "refused", { why: pre.why }); return pre; }

  const key = `${hashOf(proposal)}:${channel}`;
  const rollback = await act.recordRollback?.(proposal, channel);

  tx((d) => d.prepare(`INSERT INTO published(idempotency_key,proposal_hash,channel,rollback,at,approved_by)
    VALUES(?,?,?,?,?,?)`).run(key, hashOf(proposal), channel, JSON.stringify(rollback ?? null),
    new Date().toISOString(), approval.decided_by));

  const external = await act.send(proposal, channel);
  db().prepare("UPDATE published SET external_id=? WHERE idempotency_key=?").run(external?.id ?? null, key);

  log("publish", "info", "published", { channel, external: external?.id });
  return { ok: true, key, external };
}
