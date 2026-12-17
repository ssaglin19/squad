import { appendFileSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const QUEUE_PATH = join(ROOT, ".review-queue.jsonl");

mkdirSync(dirname(QUEUE_PATH), { recursive: true });

export function enqueueReview(items, meta = {}) {
  const now = new Date().toISOString();
  for (const item of items) {
    appendFileSync(QUEUE_PATH, JSON.stringify({
      enqueued_at: now,
      agent: meta.contract?.id ?? meta.agent ?? "unknown",
      gate: meta.contract?.gate ?? null,
      item
    }) + "\n");
  }
  return items.length;
}

export function listReviewQueue() {
  if (!existsSync(QUEUE_PATH)) return [];
  return readFileSync(QUEUE_PATH, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}
