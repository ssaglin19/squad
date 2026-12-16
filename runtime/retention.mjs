import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { archive, drop, index } from "./artifacts.mjs";
import { log } from "./log.mjs";

const ARCHIVE_AFTER_DAYS = Number(process.env.RETENTION_ARCHIVE_DAYS ?? 30);
const DELETE_AFTER_DAYS = Number(process.env.RETENTION_DELETE_DAYS ?? 90);
const DAY = 864e5;

export function sweepArtifacts({ pinned = new Set(), now = new Date() } = {}) {
  const idx = index();
  const result = { archived: 0, deleted: 0, pinnedSkipped: 0, live: 0 };

  for (const [key, rec] of Object.entries(idx)) {
    const age = (now - new Date(rec.created_at)) / DAY;
    const expired = new Date(rec.expires_at) <= now;

    if (pinned.has(rec.hash)) { result.pinnedSkipped++; continue; }

    if (rec.state === "archived") {
      if ((now - new Date(rec.archived_at)) / DAY >= DELETE_AFTER_DAYS) {
        const p = join(".artifacts/archive", key);
        if (existsSync(p)) unlinkSync(p);
        drop(key);
        result.deleted++;
      }
      continue;
    }

    if (expired || age >= ARCHIVE_AFTER_DAYS) {
      archive(key);
      result.archived++;
      continue;
    }
    result.live++;
  }

  log("retention", "info", "sweep", result);
  return result;
}

export function pinnedFrom(openRecords) {
  const s = new Set();
  for (const r of openRecords) {
    if (r.artifact_hash) s.add(r.artifact_hash);
    for (const sig of r.triangulation_signals ?? []) if (sig.artifact_hash) s.add(sig.artifact_hash);
  }
  return s;
}
