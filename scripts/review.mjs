import { pending, approve, reject } from "../runtime/review.mjs";
import { publishApproved } from "../runtime/bridge.mjs";

const [cmd, id, ...rest] = process.argv.slice(2);

if (cmd === "list") {
  for (const r of pending()) console.log(`${r.id}\t${r.channel}\t${r.proposal_hash.slice(0, 16)}\t${r.enqueued_at}`);
} else if (cmd === "approve") {
  console.log(approve(Number(id), rest[0] ?? "owner") ? "approved" : "not pending");
} else if (cmd === "reject") {
  console.log(reject(Number(id), rest[0] ?? "owner", rest[1] ?? "no reason") ? "rejected" : "not pending");
} else if (cmd === "publish") {
  console.log(JSON.stringify(await publishApproved({ adapterName: rest[0] ?? "file" })));
} else {
  console.log("usage: review.mjs list | approve <id> <by> | reject <id> <by> <reason> | publish [adapter]");
  process.exit(1);
}
