import { ingest } from "../runtime/tickets.mjs";
import { indexDoc } from "../runtime/docs.mjs";

if (process.argv[2] === "--docs") {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const docs = JSON.parse(Buffer.concat(chunks).toString());
  for (const d of docs) console.log(JSON.stringify(indexDoc(d)));
} else {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const r = ingest(Buffer.concat(chunks).toString().split("\n"));
  console.log(JSON.stringify(r));
  process.exit(r.accepted ? 0 : 1);
}
