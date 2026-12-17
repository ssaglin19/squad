import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [mode] = process.argv.slice(2);
const BACKUP = ".gates.json";

if (mode === "backfill") {
  const keep = {};
  for (const id of readdirSync("agents")) {
    const p = join("agents", id, "contract.json");
    const c = JSON.parse(readFileSync(p, "utf8"));
    keep[id] = { ...c.gate };
    c.gate.min_severity = 0;
    c.gate.min_confidence = 1.0;
    writeFileSync(p, JSON.stringify(c, null, 2) + "\n");
  }
  writeFileSync(BACKUP, JSON.stringify(keep, null, 2));
  console.log("gates open; originals saved to .gates.json");
} else if (mode === "restore") {
  const keep = JSON.parse(readFileSync(BACKUP, "utf8"));
  for (const [id, gate] of Object.entries(keep)) {
    const p = join("agents", id, "contract.json");
    const c = JSON.parse(readFileSync(p, "utf8"));
    c.gate = gate;
    writeFileSync(p, JSON.stringify(c, null, 2) + "\n");
  }
  console.log("gates restored");
} else {
  console.log("usage: gates.mjs backfill|restore");
  process.exit(1);
}
