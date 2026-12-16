import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = "agents";
const fail = [];
const bad = (id, rule) => fail.push(`${id}: ${rule}`);

const nullableWithoutNull = (out) =>
  Object.entries(out.properties ?? {})
    .filter(([, v]) => Array.isArray(v.type) && v.type.includes("null") && !v.type.includes("null"))
    .map(([k]) => k);

const unboundedIntegers = (out) =>
  Object.entries(out.properties ?? {})
    .filter(([, v]) => v.type === "integer" && (v.minimum == null || v.maximum == null))
    .map(([k]) => k);

for (const id of readdirSync(ROOT)) {
  const dir = join(ROOT, id);
  let contract, persona;
  try {
    contract = JSON.parse(readFileSync(join(dir, "contract.json"), "utf8"));
    persona = readFileSync(join(dir, "persona.md"), "utf8");
  } catch (e) {
    bad(id, `unreadable (${e.code})`);
    continue;
  }

  const out = contract.output ?? {};
  const req = out.required ?? [];

  if (/"(oneOf|anyOf)"/.test(JSON.stringify(out))) bad(id, "output uses oneOf/anyOf");
  for (const k of Object.keys(out.properties ?? {})) if (!req.includes(k)) bad(id, `property not required: ${k}`);
  if (nullableWithoutNull(out).length) bad(id, "nullable property missing null in type");
  if (unboundedIntegers(out).length) bad(id, `unbounded integer: ${unboundedIntegers(out).join(",")}`);
  if (contract.gate?.min_severity == null) bad(id, "gate missing min_severity");
  if (contract.gate?.min_confidence == null) bad(id, "gate missing min_confidence");
  if (contract.gate?.max_review == null) bad(id, "gate missing max_review");
  if (!out.properties?.confidence?.enum) bad(id, "confidence is not an enum");
  if (!req.includes("observed")) bad(id, "observed not required");
  if (!("evidence_excerpt" in (out.properties ?? {}))) bad(id, "evidence_excerpt missing");
  if (!req.includes("source")) bad(id, "source not required");
  if (!("artifact_hash" in (out.properties ?? {}))) bad(id, "artifact_hash missing");
  if (/assign.{0,20}severity/i.test(persona)) bad(id, "persona assigns severity");
  if (!/confidence/i.test(persona)) bad(id, "persona omits confidence");
  if (id.includes("gap")) {
    for (const k of ["kill_criteria", "review_by", "open_question"]) if (!req.includes(k)) bad(id, `${k} not required`);
    if (out.properties?.extensions?.maximum !== 2) bad(id, "extensions not capped at 2");
  }
}

if (fail.length) { console.error(fail.join("\n")); process.exit(1); }
console.log("lint clean");
