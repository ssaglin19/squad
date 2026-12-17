import { readFileSync } from "node:fs";
import { enqueue, jobConfig } from "./dispatch.mjs";
import { snapshots } from "./store.mjs";

export function slotRef(job, now = new Date()) {
  const iso = now.toISOString();
  const [min, hour] = String(job.cadence ?? "").split(/\s+/);
  if (min === "*") return `${job.id}:${iso.slice(0, 16)}`;
  if (hour === "*") return `${job.id}:${iso.slice(0, 13)}`;
  return `${job.id}:${iso.slice(0, 10)}`;
}

function targetsConfig() {
  try { return JSON.parse(readFileSync("config/targets.json", "utf8")); } catch { return {}; }
}

function signalsFromSnapshot(competitor, snapshot) {
  const signals = [];
  for (const [field, cell] of Object.entries(snapshot ?? {})) {
    const kind = field === "price" ? "pricing" : field;
    if (kind !== "pricing" && kind !== "tier") continue;
    if (!cell || cell.value == null) continue;
    const raw = cell.value;
    const numeric = typeof raw === "number" ? raw : Number(String(raw).replace(/[^0-9.]+/g, ""));
    const numericValue = typeof raw === "number" || (/\d/.test(String(raw)) && Number.isFinite(numeric)) ? numeric : null;
    const confidence = typeof cell.confidence === "number" ? cell.confidence : 0.5;
    const accepted = confidence >= 0.5;
    signals.push({
      kind,
      value: String(raw),
      numeric_value: numericValue,
      weight: confidence,
      source: cell.source ?? competitor,
      accepted,
      reject_reason: accepted ? null : "low_confidence_snapshot",
      artifact_hash: cell.artifact_hash,
      observed: cell.observed,
      evidence_excerpt: cell.evidence_excerpt,
      fetched_at: cell.fetched_at,
    });
  }
  return signals;
}

function pricingPayloads(job) {
  const targets = targetsConfig();
  const competitors = targets.competitors ?? [];
  const all = snapshots.all();
  return competitors.map((competitor) => ({
    job: job.id,
    subject: competitor,
    target: job.target ?? (job.fields?.join(", ") ?? job.id),
    signals: signalsFromSnapshot(competitor, all[competitor]),
  }));
}

function basePayload(job) {
  if (job.engine === "estimate") {
    const targets = targetsConfig();
    return { job: job.id, subject: targets.origin ?? "unknown", target: (job.fields ?? []).join(","), signals: [] };
  }
  if (job.engine === "rank") {
    return { job: job.id, findings: [], in_flight: [], capacity: job.capacity ?? 12, question: null };
  }
  if (job.engine === "draft") {
    return { job: job.id, asset_type: job.asset ?? null, findings: [] };
  }
  if (job.engine === "watch") {
    const targets = targetsConfig();
    return { job: job.id, entities: targets.entities ?? [], items: [], fields: job.fields ?? [] };
  }
  return { job: job.id };
}

export function defaultPayloads(job) {
  if (job.id === "pricing") return pricingPayloads(job);
  return [basePayload(job)];
}

export function defaultPayload(job) {
  return defaultPayloads(job)[0];
}

export function seedJob(jobId, { ref, payload, sourceEngine = "cron" } = {}) {
  const job = jobConfig(jobId);
  if (!job) return { skipped: "unknown_job" };
  if (job.engine === "publish") return { skipped: "not_dispatchable" };

  const baseRef = ref ?? slotRef(job);
  if (payload !== undefined) return enqueue(jobId, sourceEngine, baseRef, payload, 0);

  const payloads = defaultPayloads(job);
  if (!payloads.length) return { skipped: "no_payloads" };
  if (payloads.length === 1) return enqueue(jobId, sourceEngine, baseRef, payloads[0], 0);

  const rows = payloads.map((p, i) => ({ subject: p.subject, ...enqueue(jobId, sourceEngine, `${baseRef}:${i}`, p, 0) }));
  return { enqueued: rows.some((r) => r.enqueued), deduped: rows.every((r) => r.deduped), rows };
}
