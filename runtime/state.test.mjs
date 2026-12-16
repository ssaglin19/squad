import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { open } from "./db/index.mjs";

test("concurrent reservations cannot oversubscribe the pool", () => {
  rmSync("t.db", { force: true });
  const a = open("t.db");
  const b = open("t.db");
  const day = new Date().toISOString().slice(0, 10);
  a.prepare("INSERT INTO pool(day,total) VALUES(?,100)").run(day);

  const sql = "UPDATE pool SET reserved=reserved+? WHERE day=? AND (total-reserved-spent) >= ?";
  let granted = 0;
  for (let i = 0; i < 50; i++) {
    const d = i % 2 ? a : b;
    if (d.prepare(sql).run(30, day, 30).changes === 1) granted++;
  }
  const row = a.prepare("SELECT reserved FROM pool WHERE day=?").get(day);
  assert.equal(granted, 3);
  assert.equal(row.reserved, 90);
});
