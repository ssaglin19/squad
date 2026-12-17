export function verifyOutput(out, contract) {
  if (contract.tier === "draft") {
    const bad = (out.claims ?? []).filter((c) => c.claim_type === "fact" && !c.artifact_hash);
    return bad.length ? { ok: false, why: "unsourced_fact_claim" } : { ok: true };
  }
  if (contract.tier === "rank") {
    if (out.branch === "answer" && (!out.citations?.length || !out.answer)) {
      return { ok: false, why: "answer_without_citation" };
    }
    if (out.branch === "plan" && !(out.items?.length || out.cut > 0)) {
      return { ok: false, why: "empty_plan" };
    }
    return { ok: true };
  }
  return { ok: true };
}
