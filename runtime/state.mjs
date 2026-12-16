import { readFileSync, writeFileSync, existsSync } from "node:fs";

const PATH = ".state.json";
const blank = () => ({
  day: new Date().toISOString().slice(0, 10),
  pool: { total: 400, reserved: 0, spent: 0 },
  agents: {},
  sources: {},
});

const load = () => (existsSync(PATH) ? JSON.parse(readFileSync(PATH, "utf8")) : blank());

export function state() {
  const s = load();
  const today = new Date().toISOString().slice(0, 10);
  if (s.day !== today) return { ...blank(), sources: s.sources };
  return s;
}

export function save(s) {
  writeFileSync(PATH, JSON.stringify(s, null, 2));
}

export function agentState(s, id) {
  s.agents[id] ??= { overruns: 0, suspended: false, silentDays: 0, mode: "stream", budgetScale: 1 };
  return s.agents[id];
}
