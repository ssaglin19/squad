import { createHash } from "node:crypto";
import { intake } from "../runtime/store.mjs";

const REQUIRED = ["url", "source", "published_at", "title", "body"];

export function ingest(lines) {
  const items = [];
  const rejected = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { rejected.push({ line, why: "unparseable" }); continue; }
    const missing = REQUIRED.filter((k) => !o[k]);
    if (missing.length) { rejected.push({ line: o.url, why: `missing ${missing.join(",")}` }); continue; }
    items.push({ ...o, id: "sha256:" + createHash("sha256").update(o.url).digest("hex") });
  }
  intake.push(items);
  return { accepted: items.length, rejected };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const r = ingest(Buffer.concat(chunks).toString().split("\n"));
  console.log(JSON.stringify(r));
  process.exit(r.accepted ? 0 : 1);
}
