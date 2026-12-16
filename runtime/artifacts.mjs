import { createHash } from "node:crypto";
import { writeFileSync, readFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const LIVE = ".artifacts";
const ARCHIVE = ".artifacts/archive";
const INDEX = ".artifacts/index.json";
for (const d of [LIVE, ARCHIVE]) mkdirSync(d, { recursive: true });

let cachedIndex = null;
const loadIndex = () => (cachedIndex ??= (existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, "utf8")) : {}));
const saveIndex = (i) => { cachedIndex = i; writeFileSync(INDEX, JSON.stringify(i, null, 2)); };

export function put(body, ttlDays = 30) {
  const hash = "sha256:" + createHash("sha256").update(body).digest("hex");
  const key = hash.slice(7);
  const p = join(LIVE, key);
  if (!existsSync(p)) writeFileSync(p, body);
  const idx = loadIndex();
  idx[key] ??= { hash, bytes: body.length, created_at: new Date().toISOString(), state: "live" };
  idx[key].expires_at ??= new Date(Date.now() + ttlDays * 864e5).toISOString();
  saveIndex(idx);
  return hash;
}

export function get(hash) {
  const key = hash.slice(7);
  for (const dir of [LIVE, ARCHIVE]) {
    const p = join(dir, key);
    if (existsSync(p)) return readFileSync(p, "utf8");
  }
  return null;
}

export function archive(key) {
  const from = join(LIVE, key);
  if (!existsSync(from)) return false;
  renameSync(from, join(ARCHIVE, key));
  const idx = loadIndex();
  if (idx[key]) { idx[key].state = "archived"; idx[key].archived_at = new Date().toISOString(); saveIndex(idx); }
  return true;
}

export function drop(key) {
  const idx = loadIndex();
  delete idx[key];
  saveIndex(idx);
}

export const index = loadIndex;
