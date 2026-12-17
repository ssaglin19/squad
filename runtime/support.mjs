export function gateTicket(out, ticket, allowedDocIds = null) {
  const reasons = [];
  if (!out.citations?.length) reasons.push("no_citation");
  if (allowedDocIds && out.citations?.length) {
    const bad = out.citations.filter((c) => !allowedDocIds.has(c.doc_id));
    if (bad.length) reasons.push("cited_unretrieved_doc");
  }
  if (!out.reply && !out.escalate) reasons.push("empty_reply");

  const escalated = reasons.length > 0 || out.escalate === true;
  return {
    ...out,
    reply: escalated ? null : out.reply,
    escalate: escalated,
    escalation_reason: reasons.length ? reasons.join(",") : (out.escalation_reason ?? null),
    confidence: reasons.length ? Math.min(out.confidence ?? 0.4, 0.4) : out.confidence,
    gaps: [...(out.gaps ?? []), ...reasons],
  };
}
