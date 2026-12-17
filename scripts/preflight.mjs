import { readFileSync, existsSync } from "node:fs";
import { db } from "../runtime/db/index.mjs";
import { ensureFts } from "../runtime/docs.mjs";

const fail = [];
const warn = [];
const ok = [];

const env = ["MODEL_BASE_URL", "MODEL_API_KEY", "MODEL_EXTRACT", "MODEL_JUDGE", "MODEL_SYNTHESISE"];
for (const k of env) (process.env[k] ? ok : fail).push(`env ${k}`);

let cfg = {};
try { cfg = JSON.parse(readFileSync("config/targets.json", "utf8")); } catch { fail.push("config/targets.json unreadable"); }
if (/example\.com|test/i.test(cfg.origin ?? "")) fail.push("targets.origin is still a placeholder");
if (!cfg.competitors?.length) fail.push("targets.competitors empty");
if (!cfg.money_paths?.length) fail.push("targets.money_paths empty");

if (!ensureFts()) warn.push("FTS5 unavailable — support will fall back to LIKE");
const docs = db().prepare("SELECT COUNT(*) n FROM docs").get().n;
if (!docs) warn.push("docs corpus empty — every support ticket will escalate");
else ok.push(`docs indexed: ${docs}`);

const pool = db().prepare("SELECT * FROM pool ORDER BY day DESC LIMIT 1").get();
if (!pool) warn.push("no pool row yet (created on first run)");
else if (pool.total < 400) warn.push(`pool total ${pool.total} — backfill expects 10x`);
else ok.push(`pool total ${pool.total}`);

let gated = 0;
for (const id of ["audit", "researcher", "competitor-analyst", "pricing-analyst", "watcher", "gap-analyst", "seo", "rank", "draft", "estimate", "support"]) {
  const p = `agents/${id}/contract.json`;
  if (!existsSync(p)) { fail.push(`missing contract: ${id}`); continue; }
  const c = JSON.parse(readFileSync(p, "utf8"));
  if (c.gate.min_severity !== 0) gated++;
}
if (gated) warn.push(`${gated} agents not opened to gate 0 — run scripts/gates.mjs backfill`);
else ok.push("gates open for backfill");

if (!existsSync("crontab.txt")) warn.push("no crontab.txt");

for (const l of ok) console.log(`ok    ${l}`);
for (const l of warn) console.log(`warn  ${l}`);
for (const l of fail) console.log(`FAIL  ${l}`);
console.log(`\n${fail.length ? "blocked" : "ready"} (${ok.length} ok, ${warn.length} warn, ${fail.length} fail)`);
process.exit(fail.length ? 1 : 0);
