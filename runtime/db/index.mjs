import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SCHEMA = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "schema.sql"), "utf8");

export function open(path = process.env.DB_PATH ?? "agents.db") {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  return db;
}

let singleton;
export const db = () => (singleton ??= open());

export function tx(fn) {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try { const r = fn(d); d.exec("COMMIT"); return r; }
  catch (e) { d.exec("ROLLBACK"); throw e; }
}
