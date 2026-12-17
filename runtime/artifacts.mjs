import { createHash } from "node:crypto";
import { artifacts } from "./store.mjs";

export function put(body, ttlDays = 30) {
  const hash = "sha256:" + createHash("sha256").update(body).digest("hex");
  return artifacts.put(hash, body, ttlDays);
}

export const get = (hash) => artifacts.get(hash);
export const archive = (hash) => artifacts.archive(hash);
export const drop = (hash) => artifacts.drop(hash);
