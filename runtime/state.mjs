import { db, tx } from "./db/index.mjs";

const today = () => new Date().toISOString().slice(0, 10);

export function state() {
  const d = db();
  d.prepare("INSERT OR IGNORE INTO pool(day,total) VALUES(?,?)").run(today(), 400);
  const pool = d.prepare("SELECT * FROM pool WHERE day=?").get(today());
  const agents = {};
  for (const r of d.prepare("SELECT * FROM agent_state").all()) agents[r.id] = r;
  return { day: pool.day, pool, agents };
}

export function save(s) {
  tx((d) => {
    for (const [id, a] of Object.entries(s.agents)) {
      d.prepare(`INSERT INTO agent_state(id,overruns,suspended,silent_days,mode,budget_scale)
                 VALUES(?,?,?,?,?,?)
                 ON CONFLICT(id) DO UPDATE SET overruns=excluded.overruns, suspended=excluded.suspended,
                 silent_days=excluded.silent_days, mode=excluded.mode, budget_scale=excluded.budget_scale`)
        .run(id, a.overruns, a.suspended ? 1 : 0, a.silent_days, a.mode, a.budget_scale);
    }
  });
}

export function agentState(s, id) {
  s.agents[id] ??= { id, overruns: 0, suspended: 0, silent_days: 0, mode: "stream", budget_scale: 1 };
  return s.agents[id];
}

export function reserveAtomic(est) {
  const r = db().prepare(
    "UPDATE pool SET reserved=reserved+? WHERE day=? AND (total-reserved-spent) >= ?"
  ).run(est, today(), est);
  return r.changes === 1;
}

export function settleAtomic(est, actual) {
  const r = db().prepare(
    "UPDATE pool SET reserved=MAX(0,reserved-?), spent=spent+? WHERE day=?"
  ).run(est, actual, today());
  return r.changes === 1;
}
