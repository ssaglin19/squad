import { existsSync, readFileSync, writeFileSync, unlinkSync, mkdirSync } from "node:fs";

const DIR = ".locks";
mkdirSync(DIR, { recursive: true });
const STALE_MS = 20 * 60_000;

export function acquire(id) {
  const p = `${DIR}/${id}.lock`;
  if (existsSync(p)) {
    const held = JSON.parse(readFileSync(p, "utf8"));
    if (Date.now() - held.at < STALE_MS) return { ok: false, held };
    unlinkSync(p);
  }
  writeFileSync(p, JSON.stringify({ pid: process.pid, at: Date.now() }));
  return { ok: true };
}

export function release(id) {
  const p = `${DIR}/${id}.lock`;
  if (existsSync(p) && JSON.parse(readFileSync(p, "utf8")).pid === process.pid) unlinkSync(p);
}
