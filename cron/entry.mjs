import { readFileSync } from "node:fs";
import { run } from "../runtime/run.mjs";
import { acquire, release } from "../runtime/lock.mjs";
import { invoke } from "../runtime/invoke.mjs";

const id = process.argv[2];
const cfg = JSON.parse(readFileSync("config/targets.json", "utf8"));
const read = (p) => { try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; } };
const hostOf = (u) => new URL(u).hostname.replace(/[^a-z0-9.-]/g, "");

const BUILD = {
  audit: () => ({ origin: cfg.origin, money_paths: cfg.money_paths, max_pages: 60 }),
  seo: () => {
    const crawl = read(".store/crawl.json");
    if (!crawl) throw new Error("no crawl report; run audit first");
    return { origin: cfg.origin, crawl_report: crawl, input_hash: crawl.hash, money_paths: cfg.money_paths };
  },
  researcher: () => ({ competitors: cfg.competitors, fields: cfg.fields }),
  "competitor-analyst": () => {
    const snap = read(".store/snapshots.json");
    if (!snap) throw new Error("no snapshot; run researcher first");
    return { competitors: cfg.competitors, last_snapshot: snap };
  },
  "pricing-analyst": () => ({ competitor: cfg.competitors[0], tiers: cfg.tiers }),
  watcher: () => {
    const intake = read(".store/intake.json");
    if (!intake) throw new Error("no intake payload");
    return { entities: cfg.entities, items: intake.items };
  },
  "gap-analyst": () => {
    const reports = cfg.competitors.map((url) => {
      const pricing = read(`.store/pricing-${hostOf(url)}.json`);
      const audit = read(`.store/audit-${hostOf(url)}.json`);
      if (!pricing || !audit) throw new Error(`missing reports for ${url}`);
      return { url, pricing_report: pricing, audit_report: audit };
    });
    return { competitors: reports, own_surface: cfg.money_paths };
  },
};

if (!BUILD[id]) { console.error(`unknown agent: ${id}`); process.exit(1); }

const lock = acquire(id);
if (!lock.ok) { console.log(JSON.stringify({ agent: id, skipped: "locked", since: lock.held.at })); process.exit(0); }

const TIMEOUT = Number(process.env.AGENT_TIMEOUT_MS ?? 15 * 60_000);
const timer = setTimeout(() => { console.error("timeout"); release(id); process.exit(1); }, TIMEOUT);
timer.unref?.();

let exitCode = 0;
try {
  const contract = JSON.parse(readFileSync(`agents/${id}/contract.json`, "utf8"));
  const input = BUILD[id]();
  const result = await run(contract, input, invoke);
  if (result.dropped) exitCode = 2;
} catch (e) {
  console.error(JSON.stringify({ agent: id, error: e.message }));
  exitCode = 1;
} finally {
  clearTimeout(timer);
  release(id);
}
process.exit(exitCode);
