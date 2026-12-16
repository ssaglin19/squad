const DEST = {
  "true,true": "deliver",
  "true,false": "review",
  "false,true": "sheet",
  "false,false": "drop",
};

export function route(finding, gate) {
  const sev = finding.severity >= gate.min_severity;
  const conf = finding.confidence >= gate.min_confidence;
  return DEST[`${sev},${conf}`];
}

export function checkEvidence(f, artifact) {
  if (!artifact) return { ok: false, why: "artifact_missing" };
  if (!f.evidence_excerpt) return { ok: false, why: "no_excerpt" };
  if (!artifact.includes(f.evidence_excerpt)) return { ok: false, why: "excerpt_not_in_artifact" };
  if (f.observed && !f.evidence_excerpt.includes(f.observed)) return { ok: false, why: "observed_not_in_excerpt" };
  if (!f.observed && !f.expected) return { ok: false, why: "absence_needs_expected" };
  return { ok: true };
}

export function deliverable(finding, gate, artifact) {
  const ev = checkEvidence(finding, artifact);
  const dest = route(finding, gate);
  if (!ev.ok && dest === "deliver") return { dest: "review", evidence: ev };
  return { dest, evidence: ev };
}

export function sweep(opp, current, matches, stillHolds) {
  if (matches(opp.kill_criteria, current)) return { action: "retire", reason: "kill_criteria_met" };
  if ((opp.extensions ?? 0) >= 2) return { action: "retire", reason: "extensions_exhausted" };
  if (stillHolds(opp, current) && (opp.extensions ?? 0) === 0) return { action: "reaffirm" };
  return { action: "extend", extensions: (opp.extensions ?? 0) + 1 };
}
