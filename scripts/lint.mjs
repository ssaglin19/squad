import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = "agents";
const fail = [];
const bad = (id, rule) => fail.push(`${id}: ${rule}`);

const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);

function walkSchema(node, visit, path = "") {
  if (!isObject(node)) return;
  visit(node, path);
  if (isObject(node.properties)) {
    for (const [key, child] of Object.entries(node.properties)) {
      walkSchema(child, visit, `${path}${key}.`);
    }
  }
  if (isObject(node.items)) walkSchema(node.items, visit, `${path}[].`);
  if (isObject(node.additionalProperties)) walkSchema(node.additionalProperties, visit, `${path}*.`);
  if (isObject(node.patternProperties)) {
    for (const [key, child] of Object.entries(node.patternProperties)) {
      walkSchema(child, visit, `${path}{${key}}.`);
    }
  }
  for (const key of ["allOf", "oneOf", "anyOf", "not", "if", "then", "else"]) {
    if (Array.isArray(node[key])) node[key].forEach((child, i) => walkSchema(child, visit, `${path}${key}[${i}].`));
    else if (isObject(node[key])) walkSchema(node[key], visit, `${path}${key}.`);
  }
}

function findingSchemas(out) {
  const found = [];
  walkSchema(out, (node, path) => {
    if (!isObject(node.properties)) return;
    if ("observed" in node.properties || "evidence_excerpt" in node.properties || "confidence" in node.properties) {
      found.push({ node, path });
    }
  });
  return found;
}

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

  if (/"(oneOf|anyOf)"/.test(JSON.stringify(out))) bad(id, "output uses oneOf/anyOf");

  walkSchema(out, (node, path) => {
    if (!isObject(node.properties)) return;
    const req = node.required ?? [];
    for (const k of Object.keys(node.properties)) if (!req.includes(k)) bad(id, `property not required: ${path}${k}`);
    if (node.type === "integer" && (node.minimum == null || node.maximum == null)) {
      bad(id, `unbounded integer: ${path.replace(/\.$/, "")}`);
    }
    for (const [k, v] of Object.entries(node.properties)) {
      if (isObject(v) && v.type === "integer" && (v.minimum == null || v.maximum == null)) {
        bad(id, `unbounded integer: ${path}${k}`);
      }
    }
  });

  if (nullableWithoutNull(out).length) bad(id, "nullable property missing null in type");

  const isRank = contract.tier === "rank";
  const isDraft = contract.tier === "draft";
  const isEstimate = contract.tier === "estimate";
  const isSupport = contract.tier === "support";
  if (isSupport) {
    const req = out.required ?? [];
    if (!req.includes("citations")) bad(id, "support must include citations");
    if (!req.includes("escalate")) bad(id, "support must include escalate");
    if (!out.properties?.confidence?.enum) bad(id, "confidence is not an enum");
    const cit = out.properties?.citations?.items;
    if (!cit?.required?.includes("doc_id")) bad(id, "citations must carry doc_id");
    if (contract.delivery?.approval_required !== true) bad(id, "support delivery needs approval");
  } else if (isEstimate) {
    const req = out.required ?? [];
    if (!req.includes("branch")) bad(id, "estimate must declare branch");
    if (!req.includes("signals")) bad(id, "estimate must include signals");
    if (!out.properties?.confidence?.enum) bad(id, "confidence is not an enum");
    const sig = out.properties?.signals?.items;
    if (!sig?.required?.includes("accepted")) bad(id, "signals must record accepted");
    if (!sig?.required?.includes("source")) bad(id, "signals must carry source");
    if (!sig?.required?.includes("artifact_hash")) bad(id, "signals must carry artifact_hash");
  } else if (isRank) {
    const req = out.required ?? [];
    if (!req.includes("citations")) bad(id, "rank must require citations");
    if (!req.includes("branch")) bad(id, "rank must declare branch");
    const item = out.properties?.items?.items;
    if (!item?.required?.includes("from_finding_ids")) bad(id, "rank items must cite findings");
    const cite = out.properties?.citations?.items;
    if (!cite?.required?.includes("source")) bad(id, "rank citations must carry source");
    if (!out.properties?.confidence?.enum) bad(id, "confidence is not an enum");
    if (contract.delivery?.approval_required !== true) bad(id, "rank must require approval");
  } else if (isDraft) {
    const req = out.required ?? [];
    if (!req.includes("claims")) bad(id, "draft must require claims");
    const c = out.properties?.claims?.items;
    if (!c?.required?.includes("artifact_hash")) bad(id, "claims must carry artifact_hash");
    if (!c?.required?.includes("source")) bad(id, "claims must carry source");
    if (!out.properties?.confidence?.enum) bad(id, "confidence is not an enum");
    if (contract.delivery?.approval_required !== true) bad(id, "draft must require approval");
  } else {
    const findings = findingSchemas(out);
    if (findings.length === 0) bad(id, "no finding schema with observed/confidence/evidence");
    for (const { node, path } of findings) {
      const props = node.properties ?? {};
      const req = node.required ?? [];
      if (!props.confidence?.enum) bad(id, `confidence is not an enum: ${path}confidence`);
      if (!req.includes("observed")) bad(id, `observed not required: ${path}`);
      if (!("evidence_excerpt" in props)) bad(id, `evidence_excerpt missing: ${path}`);
      if (!req.includes("source")) bad(id, `source not required: ${path}`);
      if (!("artifact_hash" in props)) bad(id, `artifact_hash missing: ${path}`);
      if (id.includes("gap")) {
        for (const k of ["kill_criteria", "review_by", "open_question"]) if (!req.includes(k)) bad(id, `${k} not required: ${path}`);
        if (props.extensions?.maximum !== 2) bad(id, `extensions not capped at 2: ${path}`);
      }
    }
  }

  if (contract.gate?.min_severity == null) bad(id, "gate missing min_severity");
  if (contract.gate?.min_confidence == null) bad(id, "gate missing min_confidence");
  if (contract.gate?.max_review == null) bad(id, "gate missing max_review");
  if (/assign.{0,20}severity/i.test(persona)) bad(id, "persona assigns severity");
  if (!/confidence/i.test(persona)) bad(id, "persona omits confidence");
}

if (fail.length) { console.error(fail.join("\n")); process.exit(1); }
console.log("lint clean");
