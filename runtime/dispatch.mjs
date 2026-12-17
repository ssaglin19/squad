import { readFileSync } from "node:fs";
import { db } from "./db/index.mjs";
import { log } from "./log.mjs";

const MAX_DEPTH = 3;
const MAX_PER_DAY = 40;

const jobs = JSON.parse(readFileSync("config/jobs.json", "utf8")).jobs;
const byId = new Map(jobs.map((j) => [j.id, j]));
const ENGINES = JSON.parse(readFileSync("config/engines.json", "utf8"));
export const engineOfContract = (contractId) => ENGINES[contractId] ?? contractId;
export const jobConfig = (jobId) => byId.get(jobId) ?? null;

const OVERRIDE_KEYS = new Set(["model_class", "gate", "credits", "governor", "delivery", "postprocess", "priority"]);
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v);
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isPlain(v) && isPlain(a[k]) ? merge(a[k], v) : v;
  return out;
};

export function applyOverrides(base, overrides = {}) {
  for (const k of Object.keys(overrides)) {
    if (!OVERRIDE_KEYS.has(k)) throw new Error(`override not allowed: ${k}`);
  }
  return merge(base, overrides);
}

const ENGINE_CONTRACT = { watch: "watcher" };

export function contractForJob(jobId) {
  const job = byId.get(jobId);
  const engine = job?.engine ?? engineOfContract(jobId);
  const contractId = ENGINE_CONTRACT[engine] ?? engine;
  const base = JSON.parse(readFileSync(`agents/${contractId}/contract.json`, "utf8"));
  return applyOverrides(base, job?.overrides ?? {});
}

export function downstreamOf(engine) {
  return jobs.filter((j) => (j.from ?? []).includes(engine));
}

export function enqueue(jobId, sourceEngine, sourceRef, payload, depth = 0) {
  if (depth > MAX_DEPTH) { log("dispatch", "warn", "depth_exceeded", { jobId, depth }); return { skipped: "depth" }; }
  const job = byId.get(jobId);
  if (!job) return { skipped: "unknown_job" };

  const today = new Date().toISOString().slice(0, 10);
  const n = db().prepare("SELECT COUNT(*) n FROM dispatches WHERE job=? AND created_at LIKE ?").get(jobId, `${today}%`).n;
  if (n >= (job.per_day ?? MAX_PER_DAY)) { log("dispatch", "warn", "daily_cap", { jobId, n }); return { skipped: "daily_cap" }; }

  const r = db().prepare(`INSERT OR IGNORE INTO dispatches(job,source_engine,source_ref,payload,depth,created_at)
    VALUES(?,?,?,?,?,?)`).run(jobId, sourceEngine, sourceRef, JSON.stringify(payload), depth, new Date().toISOString());
  return { enqueued: r.changes === 1, deduped: r.changes === 0 };
}

export function pending(limit = 10) {
  return db().prepare("SELECT * FROM dispatches WHERE state='pending' ORDER BY depth, id LIMIT ?").all(limit);
}

export function claim(id) {
  return db().prepare("UPDATE dispatches SET state='running', ran_at=? WHERE id=? AND state='pending'")
    .run(new Date().toISOString(), id).changes === 1;
}

export function finish(id, error = null) {
  db().prepare("UPDATE dispatches SET state=?, error=? WHERE id=?").run(error ? "failed" : "done", error, id);
}

export function fanOut(engine, items, depth = 0) {
  const targets = downstreamOf(engine);
  let n = 0;
  for (const it of items) {
    const ref = it.artifact_hash ?? it.key ?? JSON.stringify(it).slice(0, 64);
    for (const t of targets) if (enqueue(t.id, engine, ref, it, depth + 1).enqueued) n++;
  }
  return n;
}

export const engineOf = (jobId) => byId.get(jobId)?.engine ?? jobId;
