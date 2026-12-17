import { orderItems, validateItems } from "./rank.mjs";
import { aggregate } from "./estimate.mjs";
import { gateTicket } from "./support.mjs";

export const POSTPROCESS = {
  rank(out, _contract, input) {
    const { items, cut } = orderItems(out.items ?? [], {
      capacity: input.capacity,
      inFlight: input.in_flight ?? [],
    });
    const unsourced = validateItems(items);
    const gaps = [...(out.gaps ?? [])];
    for (const k of unsourced) gaps.push(`dropped unsourced item: ${k}`);
    const kept = items.filter((i) => !unsourced.includes(i.key));
    return { ...out, items: kept, cut: cut + unsourced.length, gaps };
  },

  estimate(out, _contract, input) {
    return aggregate(out, input.job);
  },

  support(out, _contract, input) {
    const allowed = new Set((input.docs ?? []).map((d) => d.id));
    return gateTicket(out, input.ticket, allowed.size ? allowed : null);
  },

  draft(out) {
    const gaps = [...(out.gaps ?? [])];
    const claims = [];
    for (const c of out.claims ?? []) {
      if (c.claim_type === "fact" && !c.artifact_hash) {
        gaps.push(`dropped unsourced claim: ${c.text.slice(0, 60)}`);
        continue;
      }
      claims.push(c);
    }
    return { ...out, claims, gaps };
  },
};
