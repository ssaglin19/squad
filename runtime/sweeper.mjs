import { sweep } from "./router.mjs";
import { opportunities } from "./store.mjs";
import { log } from "./log.mjs";

const MAX_REVIEW_DAYS = 45;
const stats = { retired: 0, reaffirmed: 0, extended: 0 };

export async function sweepAll(refetch, matches, stillHolds, now = new Date()) {
  const results = [];
  for (const opp of opportunities.due(now.toISOString())) {
    const current = await refetch(opp);
    const decision = current
      ? sweep(opp, current, matches, stillHolds)
      : { action: "retire", reason: "unrefetchable" };
    if (decision.action === "extend") {
      const next = new Date(now);
      next.setDate(next.getDate() + 30);
      const capped = Math.min(next.getTime(), new Date(opp.created_at).getTime() + MAX_REVIEW_DAYS * 864e5);
      decision.review_by = new Date(capped).toISOString();
      stats.extended++;
    }
    if (decision.action === "retire") stats.retired++;
    if (decision.action === "reaffirm") stats.reaffirmed++;
    opportunities.apply(opp.id, decision);
    log("sweeper", "info", decision.action, { id: opp.id, reason: decision.reason });
    results.push({ id: opp.id, ...decision });
  }
  return { results, stats };
}

export function health() {
  const total = stats.retired + stats.reaffirmed;
  if (!total) return "insufficient_data";
  const ratio = stats.retired / total;
  if (ratio > 0.7) return "overproducing: raise min_severity";
  if (ratio < 0.1) return "underproducing: lower min_severity";
  return "nominal";
}
