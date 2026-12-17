import { findings } from "../runtime/store.mjs";

const [agent] = process.argv.slice(2);
if (!agent) { console.error("usage: calibrate.mjs <agent>"); process.exit(1); }

const rows = findings.distribution(agent);
if (!rows.length) { console.error("no marked findings"); process.exit(1); }

const bands = new Map();
for (const r of rows) {
  const b = bands.get(r.band) ?? { useful: 0, noise: 0 };
  if (r.verdict === "useful") b.useful += r.n; else b.noise += r.n;
  bands.set(r.band, b);
}

let best = null;
const desc = [...bands.entries()].sort((a, b) => b[0] - a[0]);
console.log("band\tuseful\tnoise\tprecision");
for (const [band, v] of desc) {
  const total = v.useful + v.noise;
  const p = total ? v.useful / total : 0;
  console.log(`${band}-${band + 9}\t${v.useful}\t${v.noise}\t${p.toFixed(2)}`);
  if (p >= 0.7 && total >= 5) best = band;
}

if (best == null) console.log("\nno band clears 0.70 precision with >=5 samples");
else console.log(`\nsuggested min_severity: ${best}`);
