const CONF = { high: 1.0, medium: 0.75, low: 0.5, insufficient: 0.4 };
const MIN_SIGNALS = 3;

export function weightedMedian(pairs) {
  const sorted = [...pairs].sort((a, b) => a.value - b.value);
  const total = sorted.reduce((s, p) => s + p.weight, 0);
  let acc = 0;
  for (const p of sorted) {
    acc += p.weight;
    if (acc >= total / 2) return p.value;
  }
  return sorted[sorted.length - 1].value;
}

export function weightedMode(pairs) {
  const groups = new Map();
  for (const p of pairs) groups.set(p.label, (groups.get(p.label) ?? 0) + p.weight);
  const total = [...groups.values()].reduce((s, v) => s + v, 0);
  const [label, w] = [...groups.entries()].sort((a, b) => b[1] - a[1])[0];
  return { label, agreement: total ? w / total : 0 };
}

export function aggregate(out, job) {
  if (out.branch === "direct") {
    return { ...out, signals: [], confidence: CONF.high, spread_ratio: null, agreement: null };
  }

  const accepted = (out.signals ?? []).filter((s) => s.accepted);
  if (accepted.length < MIN_SIGNALS) {
    return { ...out, confidence: CONF.insufficient, gaps: [...(out.gaps ?? []), "fewer than three accepted signals"] };
  }

  if (job === "positioning") {
    const { label, agreement } = weightedMode(accepted.map((s) => ({ label: s.value, weight: s.weight })));
    const conf = agreement >= 0.7 ? "high" : agreement >= 0.5 ? "medium" : agreement >= 0.35 ? "low" : "insufficient";
    return { ...out, label_estimate: label, numeric_estimate: null, agreement: Number(agreement.toFixed(3)), confidence: CONF[conf] };
  }

  const pairs = accepted.filter((s) => s.numeric_value != null).map((s) => ({ value: s.numeric_value, weight: s.weight }));
  if (pairs.length < MIN_SIGNALS) {
    return { ...out, confidence: CONF.insufficient, gaps: [...(out.gaps ?? []), "fewer than three numeric signals"] };
  }
  const median = weightedMedian(pairs);
  const values = pairs.map((p) => p.value);
  const spread = median ? (Math.max(...values) - Math.min(...values)) / median : null;
  const conf = spread <= 0.2 ? "high" : spread <= 0.35 ? "medium" : spread <= 0.5 ? "low" : "insufficient";
  return {
    ...out, numeric_estimate: median, label_estimate: null,
    range_min: Math.min(...values), range_max: Math.max(...values),
    spread_ratio: spread == null ? null : Number(spread.toFixed(3)), confidence: CONF[conf],
  };
}
