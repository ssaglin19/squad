import { readFileSync } from "node:fs";
import { pending, claim, finish, fanOut } from "../runtime/dispatch.mjs";
import { run } from "../runtime/run.mjs";
import { invoke, assertModels } from "../runtime/invoke.mjs";
import { acquire, release } from "../runtime/lock.mjs";
import { engineOf } from "../runtime/dispatch.mjs";

assertModels();
const lock = acquire("dispatch");
if (!lock.ok) { console.log(JSON.stringify({ skipped: "locked" })); process.exit(0); }

let done = 0;
try {
  for (const row of pending(10)) {
    if (!claim(row.id)) continue;
    try {
      const contract = JSON.parse(readFileSync(`agents/${engineOf(row.job)}/contract.json`, "utf8"));
      const result = await run(contract, JSON.parse(row.payload), invoke);
      if (result.dropped) { finish(row.id, "schema_drop"); continue; }
      const out = result.out ?? {};
      const items = out.items ?? out.opportunities ?? [out];
      const n = fanOut(contract.id, items.map((i) => ({ ...i, __depth: row.depth })));
      finish(row.id);
      done++;
      console.log(JSON.stringify({ job: row.job, depth: row.depth, fanned: n }));
    } catch (e) {
      finish(row.id, e.message);
    }
  }
} finally {
  release("dispatch");
}
console.log(JSON.stringify({ dispatched: done }));
