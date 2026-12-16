import { createHash } from "node:crypto";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";

const DIR = ".artifacts";
mkdirSync(DIR, { recursive: true });

export function put(body) {
  const hash = "sha256:" + createHash("sha256").update(body).digest("hex");
  const p = `${DIR}/${hash.slice(7)}`;
  if (!existsSync(p)) writeFileSync(p, body);
  return hash;
}

export function get(hash) {
  const p = `${DIR}/${hash.slice(7)}`;
  return existsSync(p) ? readFileSync(p, "utf8") : null;
}
