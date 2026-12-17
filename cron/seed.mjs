import { seedJob } from "../runtime/seed.mjs";

const args = process.argv.slice(2);
const jobId = args[0];
if (!jobId) {
  console.error("usage: seed.mjs <job-id> [--ref <ref>] [--payload '<json>']");
  process.exit(1);
}

let ref;
let payload;
for (let i = 1; i < args.length; i++) {
  if (args[i] === "--ref") ref = args[++i];
  else if (args[i] === "--payload") payload = JSON.parse(args[++i]);
}

const r = seedJob(jobId, { ref, payload });
console.log(JSON.stringify({ job: jobId, ...r }));
process.exit(r.skipped ? 1 : 0);
