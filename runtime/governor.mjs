import { state, save, agentState, reserveAtomic, settleAtomic } from "./state.mjs";

const CLASS_PRICE = { extract: 1, judge: 3, synthesise: 8 };
const PRIORITY_FLOOR = { 1: 0, 2: 0.25, 3: 0.5 };

export function admit(agent, inputChars) {
  const s = state();
  const a = agentState(s, agent.id);
  if (a.suspended) { save(s); return { ok: false, why: "suspended" }; }

  const est = Math.ceil(inputChars / 4) * CLASS_PRICE[agent.model_class];
  if (est > agent.credits.per_run_max) { save(s); return { ok: false, why: "over_run_ceiling", est }; }

  const pct = (s.pool.total - s.pool.reserved - s.pool.spent) / s.pool.total;
  if (pct < (PRIORITY_FLOOR[agent.priority] ?? 0.5) && agent.priority !== 1) {
    save(s);
    return { ok: false, why: "pool_deferred", est };
  }
  if (!reserveAtomic(est)) { save(s); return { ok: false, why: "pool_exhausted", est }; }
  save(s);
  return { ok: true, est };
}

export function settle(agent, est, actual) {
  const s = state();
  const a = agentState(s, agent.id);
  settleAtomic(est, actual);
  if (actual > est * 2) a.overruns += 1; else a.overruns = 0;
  if (a.overruns >= 3) a.suspended = 1;
  save(s);
  return { suspended: Boolean(a.suspended) };
}

export function effectiveBudget(agent) {
  const a = agentState(state(), agent.id);
  const base = agent.governor?.rate_target_per_day ?? 0;
  return Math.max(1, Math.floor(base * a.budget_scale));
}

export function recordAck(agentId, acked) {
  const s = state();
  const a = agentState(s, agentId);
  a.silent_days = acked ? 0 : a.silent_days + 1;
  if (a.silent_days >= 5) a.mode = "digest";
  if (acked) a.mode = "stream";
  save(s);
  return a.mode;
}

export function applySourceShare(items, budget, maxShare = 0.3) {
  const cap = Math.max(1, Math.floor(budget * maxShare));
  const seen = {};
  const first = [];
  const overflow = [];
  for (const it of items) {
    seen[it.source] = (seen[it.source] ?? 0) + 1;
    (seen[it.source] <= cap ? first : overflow).push(it);
  }
  return [...first, ...overflow].slice(0, budget);
}

export function noteSource(s, source, noisy) {
  const r = (s.sources[source] ??= { runs: 0, noisy: 0 });
  r.runs += 1;
  if (noisy) r.noisy += 1;
  if (r.runs >= 10 && r.noisy / r.runs > 0.9) r.sample = "weekly";
}

export function applyGroupCap(items, budget, key, perGroup) {
  const counts = {};
  const first = [];
  const overflow = [];
  for (const it of items) {
    counts[it[key]] = (counts[it[key]] ?? 0) + 1;
    (counts[it[key]] <= perGroup ? first : overflow).push(it);
  }
  return [...first, ...overflow].slice(0, budget);
}
