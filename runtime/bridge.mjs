import { approved, approvalFor, markPublished, markError } from "./review.mjs";
import { publish } from "./publish.mjs";
import { log } from "./log.mjs";

export async function publishApproved({ adapterName = "file", limit = 20 } = {}) {
  const rows = approved().slice(0, limit);
  const out = { published: 0, failed: 0 };

  for (const row of rows) {
    const proposal = JSON.parse(row.proposal);
    const r = await publish(proposal, approvalFor(row), row.channel, adapterName);
    if (r.ok) { markPublished(row.id, r.key); out.published++; }
    else { markError(row.id, r.why); out.failed++; log("bridge", "warn", "publish_refused", { id: row.id, why: r.why }); }
  }
  return out;
}
