const EFFORT = { S: 1.0, M: 0.7, L: 0.4 };

export function orderItems(items, { capacity, inFlight = [] }) {
  const seen = new Set(inFlight);
  const unique = [];
  for (const it of items) {
    if (seen.has(it.key)) continue;
    seen.add(it.key);
    unique.push(it);
  }

  const scored = unique.map((it) => ({
    item: it,
    score: Math.round((it.impact ?? 0) * EFFORT[it.effort]),
  }));

  scored.sort((a, b) => b.score - a.score || a.item.key.localeCompare(b.item.key));

  const kept = scored.slice(0, capacity).map(({ item }) => item);
  return { items: kept, cut: scored.length - kept.length };
}

export function validateItems(items) {
  return items.filter((it) => !it.from_finding_ids?.length).map((it) => it.key);
}
