import { artifacts } from "./store.mjs";
import { log } from "./log.mjs";

const ARCHIVE_AFTER_DAYS = Number(process.env.RETENTION_ARCHIVE_DAYS ?? 30);
const DELETE_AFTER_DAYS = Number(process.env.RETENTION_DELETE_DAYS ?? 90);
const DAY = 864e5;

export function sweepArtifacts({ pinned = new Set(), now = new Date() } = {}) {
  const expiredBefore = new Date(now - 0).toISOString();
  const createdBefore = new Date(now - ARCHIVE_AFTER_DAYS * DAY).toISOString();
  const archivedBefore = new Date(now - DELETE_AFTER_DAYS * DAY).toISOString();

  const rows = artifacts.sweepable(expiredBefore, createdBefore, archivedBefore);
  const pinnedLive = artifacts.pinned([...pinned]);
  const result = { archived: 0, deleted: 0, pinnedSkipped: 0 };

  for (const row of rows) {
    if (pinnedLive.has(row.hash)) { result.pinnedSkipped++; continue; }
    if (row.state === "archived") { artifacts.drop(row.hash); result.deleted++; }
    else if (artifacts.archive(row.hash)) result.archived++;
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
