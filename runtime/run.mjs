import { admit, settle, effectiveBudget, applySourceShare, applyGroupCap } from "./governor.mjs";
import { deliverable, route } from "./router.mjs";
import { validate } from "./validate.mjs";
import { get } from "./artifacts.mjs";
import { findings } from "./store.mjs";
import { POSTPROCESS } from "./postprocess.mjs";
import { verifyOutput } from "./verify.mjs";
import { ADAPTERS } from "./adapters.mjs";
import { invokeAgent } from "./invoke.mjs";

const log = (id, level, msg, extra = {}) =>
  console.log(JSON.stringify({ t: new Date().toISOString(), agent: id, level, msg, ...extra }));

const DEST_CAP = { deliver: Infinity, review: null, sheet: Infinity, drop: Infinity };

export async function run(contract, input, invoke = invokeAgent, { dry = false, adapters = {} } = {}) {
  const id = contract.id;
  const inputChars = JSON.stringify(input).length;

  const a = admit(contract, inputChars);
  if (!a.ok) { log(id, "warn", "admitted:false", { why: a.why }); return { skipped: a.why }; }

  let out, errs = [];
  const attempts = (contract.retry?.max ?? 0) + 1;
  let tokens = null;
  for (let i = 1; i <= attempts; i++) {
    const res = await invoke(contract, input);
    out = res.data ?? res;
    tokens = res.tokens ?? null;
    errs = validate(out, contract.output);
    if (!errs.length) break;
    log(id, "warn", "schema_invalid", { attempt: i, errs: errs.slice(0, 5) });
  }
  const fallback = Math.ceil(JSON.stringify(out ?? "").length / 4) * ({ extract: 1, judge: 3, synthesise: 8 }[contract.model_class]);
  if (contract.postprocess && POSTPROCESS[contract.postprocess]) {
    out = POSTPROCESS[contract.postprocess](out, contract, input);
    errs = validate(out, contract.output);
  }

  const actual = tokens ?? fallback;
  if (!dry) settle(contract, a.est, actual);

  if (errs.length) { log(id, "error", "dropped:schema", { errs: errs.slice(0, 5) }); return { dropped: "schema_invalid", errs }; }

  const v = verifyOutput(out, contract);
  if (!v.ok) { log(id, "warn", "verify_failed", { why: v.why }); }

  const scope = contract.delivery?.scope ?? "item";
  let items = scope === "run"
    ? [{ severity: out.severity, confidence: out.confidence, __whole: true }]
    : Array.isArray(out.findings) ? out.findings
    : Array.isArray(out.opportunities) ? out.opportunities
    : Array.isArray(out.proposals) ? out.proposals
    : Array.isArray(out.tiers_reported) ? out.tiers_reported
    : Array.isArray(out.flagged) ? out.flagged
    : Array.isArray(out.items) ? out.items
    : [];

  if (contract.gate?.max_per_competitor) {
    const maxItems = contract.output?.properties?.opportunities?.maxItems ?? items.length;
    items = applyGroupCap(items, maxItems, "competitor", contract.gate.max_per_competitor);
  }

  const buckets = { deliver: [], review: [], sheet: [], drop: [] };
  for (const it of items) {
    if (it.__whole) {
      const dest = v.ok ? route(it, contract.gate) : "review";
      buckets[dest].push(out);
      continue;
    }
    const artifact = it.artifact_hash ? get(it.artifact_hash) : null;
    const { dest, evidence } = deliverable(it, contract.gate, artifact);
    if (!evidence.ok) log(id, "info", "evidence_fail", { why: evidence.why });
    buckets[dest].push(it);
  }

  for (const [dest, arr] of Object.entries(buckets)) findings.record(id, arr, dest);

  const reviewCap = contract.gate.max_review ?? 10;
  const reviewItems = buckets.review.slice(0, reviewCap);
  const delivered = contract.governor?.rate_target_per_day
    ? applySourceShare(buckets.deliver, effectiveBudget(contract))
    : buckets.deliver;

  const summary = {
    delivered: delivered.length, review: reviewItems.length,
    sheet: buckets.sheet.length, dropped: buckets.drop.length, est: a.est, actual,
  };

  const channels = { ...ADAPTERS, ...adapters };
  const channel = contract.delivery.channel.split(":")[0];
  const adapter = channels[channel];
  const BACKFILL = process.env.BACKFILL === "1";
  if (delivered.length && !BACKFILL) {
    if (!adapter) throw new Error(`No adapter for channel: ${channel}`);
    await adapter(delivered, { contract });
  }
  if (reviewItems.length && !BACKFILL) await channels.review(reviewItems, { contract });

  log(id, "info", "done", summary);
  return { summary, out };
}
