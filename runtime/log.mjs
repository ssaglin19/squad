export function log(agent, level, msg, extra = {}) {
  console.log(JSON.stringify({ t: new Date().toISOString(), agent, level, msg, ...extra }));
}
