import { readFileSync } from "node:fs";
import { run } from "../runtime/run.mjs";
import { acquire, release } from "../runtime/lock.mjs";
import { invoke, assertModels } from "../runtime/invoke.mjs";
import { reports, snapshots, intake } from "../runtime/store.mjs";
import { fanOut, engineOfContract } from "../runtime/dispatch.mjs";

const id = process.argv[2];
const cfg = JSON.parse(readFileSync("config/targets.json", "utf8"));
const hostOf = (u) => new URL(u).hostname.replace(/[^a-z0-9.-]/g, "");

const BUILD = {
  audit: () => ({ origin: cfg.origin, money_paths: cfg.money_paths, max_pages: 60 }),
  seo: () => {
    const crawl = reports.get("crawl", hostOf(cfg.origin));
    if (!crawl) throw new Error("no crawl report; run audit first");
    return { origin: cfg.origin, crawl_report: crawl, input_hash: crawl.hash, money_paths: cfg.money_paths };
  },
  researcher: () => ({ competitors: cfg.competitors, fields: cfg.fields }),
  "competitor-analyst": () => {
    const snap = snapshots.all();
    if (!Object.keys(snap).length) throw new Error("no snapshot; run researcher first");
    return { competitors: cfg.competitors, last_snapshot: snap };
  },
  "pricing-analyst": () => ({ competitor: cfg.competitors[0], tiers: cfg.tiers }),
  watcher: () => {
    const items = intake.pending();
    if (!items.length) throw new Error("no intake payload");
    return { entities: cfg.entities, items };
  },
  "gap-analyst": () => {
    const reportsByCompetitor = cfg.competitors.map((url) => {
      const pricing = reports.get("pricing", hostOf(url));
      const audit = reports.get("audit", hostOf(url));
      if (!pricing || !audit) throw new Error(`missing reports for ${url}`);
      return { url, pricing_report: pricing, audit_report: audit };
    });
    return { competitors: reportsByCompetitor, own_surface: cfg.money_paths };
  },
};

if (!BUILD[id]) { console.error(`unknown agent: ${id}`); process.exit(1); }

assertModels();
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
  if (result.out) {
    const h = hostOf(cfg.origin);
    if (id === "audit") reports.set("audit", h, result.out);
    if (id === "pricing-analyst") reports.set("pricing", hostOf(input.competitor), result.out);
    if (id === "seo") reports.set("crawl", h, { ...result.out, hash: input.input_hash });
    if (id === "researcher" && result.out.snapshot) {
      for (const [c, fields] of Object.entries(result.out.snapshot)) snapshots.set(c, fields);
    }
    if (id === "watcher") intake.clear(input.items.map((i) => i.id));

    const items = result.out.findings ?? result.out.items ?? result.out.opportunities ?? result.out.tiers_reported ?? result.out.proposals ?? result.out.flagged ?? [];
    const fanned = fanOut(engineOfContract(id), items, 0);
    if (fanned) console.error(JSON.stringify({ agent: id, fanned }));
  }
  if (result.dropped) exitCode = 2;
} catch (e) {
  console.error(JSON.stringify({ agent: id, error: e.message }));
  exitCode = 1;
} finally {
  clearTimeout(timer);
  release(id);
}
process.exit(exitCode);
