import { findings } from "../runtime/store.mjs";
const [id, verdict] = process.argv.slice(2);
findings.mark(Number(id), verdict);
console.log(`${id} -> ${verdict}`);
