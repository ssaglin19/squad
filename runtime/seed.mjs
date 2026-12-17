import { readFileSync } from "node:fs";
import { enqueue, jobConfig } from "./dispatch.mjs";

export function slotRef(job, now = new Date()) {
  const iso = now.toISOString();
  const [min, hour] = String(job.cadence ?? "").split(/\s+/);
  if (min === "*") return `${job.id}:${iso.slice(0, 16)}`;
  if (hour === "*") return `${job.id}:${iso.slice(0, 13)}`;
  return `${job.id}:${iso.slice(0, 10)}`;
}

export function defaultPayload(job) {
  if (job.engine === "estimate") {
    let targets = {};
    try { targets = JSON.parse(readFileSync("config/targets.json", "utf8")); } catch {}
    return { job: job.id, subject: targets.origin ?? "unknown", target: (job.fields ?? []).join(","), signals: [] };
  }
  if (job.engine === "rank") {
    return { job: job.id, findings: [], in_flight: [], capacity: job.capacity ?? 12, question: null };
  }
  if (job.engine === "draft") {
    return { job: job.id, asset_type: job.asset ?? null, findings: [] };
  }
  return { job: job.id };
}

export function seedJob(jobId, { ref, payload, sourceEngine = "cron" } = {}) {
  const job = jobConfig(jobId);
  if (!job) return { skipped: "unknown_job" };
  return enqueue(jobId, sourceEngine, ref ?? slotRef(job), payload ?? defaultPayload(job), 0);
}
