import { findings } from "../runtime/store.mjs";

const [agent, verdict, limit = "20"] = process.argv.slice(2);
const rows = findings.unmarked(agent).slice(0, Number(limit));
for (const r of rows) console.log(r.id, r.severity);
console.log(`\nmark with: node scripts/mark-one.mjs <id> useful|noise`);
