import { db, tx } from "./db/index.mjs";

const now = () => new Date().toISOString();
const days = (n) => new Date(Date.now() + n * 864e5).toISOString();

export const artifacts = {
  put(hash, body, ttlDays = 30) {
    db().prepare(`INSERT INTO artifacts(hash,body,state,created_at,expires_at) VALUES(?,?,'live',?,?)
                  ON CONFLICT(hash) DO NOTHING`).run(hash, body, now(), days(ttlDays));
    return hash;
  },
  get(hash) {
    return db().prepare("SELECT body FROM artifacts WHERE hash=?").get(hash)?.body ?? null;
  },
  archive(hash) {
    return db().prepare("UPDATE artifacts SET state='archived', archived_at=? WHERE hash=? AND state='live'").run(now(), hash).changes === 1;
  },
  drop(hash) {
    db().prepare("DELETE FROM artifacts WHERE hash=?").run(hash);
  },
  sweepable(cutoffExpired, cutoffCreated, cutoffArchived) {
    return db().prepare(`SELECT hash, state, created_at, archived_at FROM artifacts
      WHERE (state='live' AND (expires_at <= ? OR created_at <= ?))
         OR (state='archived' AND archived_at <= ?)`).all(cutoffExpired, cutoffCreated, cutoffArchived);
  },
  pinned(hashes) {
    if (!hashes.length) return new Set();
    const q = hashes.map(() => "?").join(",");
    return new Set(db().prepare(`SELECT DISTINCT hash FROM artifacts WHERE hash IN (${q})`).all(...hashes).map((r) => r.hash));
  },
};

export const opportunities = {
  upsert(o) {
    db().prepare(`INSERT INTO opportunities(id,competitor,payload,review_by,extensions,created_at)
                  VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`).run(
      o.id, o.competitor, JSON.stringify(o), o.review_by, o.extensions ?? 0, o.created_at ?? now());
  },
  open() {
    return db().prepare("SELECT * FROM opportunities WHERE state='open'").all()
      .map((r) => ({ ...JSON.parse(r.payload), id: r.id, extensions: r.extensions, review_by: r.review_by, created_at: r.created_at }));
  },
  due(at = now()) {
    return db().prepare("SELECT * FROM opportunities WHERE state='open' AND review_by <= ?").all(at)
      .map((r) => ({ ...JSON.parse(r.payload), id: r.id, extensions: r.extensions, review_by: r.review_by, created_at: r.created_at }));
  },
  apply(id, d) {
    tx((x) => {
      if (d.action === "retire") return x.prepare("UPDATE opportunities SET state='retired' WHERE id=?").run(id);
      x.prepare("UPDATE opportunities SET extensions=?, review_by=? WHERE id=?").run(d.extensions ?? 0, d.review_by ?? now(), id);
    });
  },
};

export const reports = {
  set(kind, host, payload) {
    db().prepare(`INSERT INTO reports(kind,host,payload,captured_at) VALUES(?,?,?,?)
                  ON CONFLICT(kind,host) DO UPDATE SET payload=excluded.payload, captured_at=excluded.captured_at`)
      .run(kind, host, JSON.stringify(payload), now());
  },
  get(kind, host) {
    const r = db().prepare("SELECT payload FROM reports WHERE kind=? AND host=?").get(kind, host);
    return r ? JSON.parse(r.payload) : null;
  },
};

export const snapshots = {
  set(competitor, payload) {
    db().prepare(`INSERT INTO snapshots(competitor,payload,captured_at) VALUES(?,?,?)
                  ON CONFLICT(competitor) DO UPDATE SET payload=excluded.payload, captured_at=excluded.captured_at`)
      .run(competitor, JSON.stringify(payload), now());
  },
  all() {
    const out = {};
    for (const r of db().prepare("SELECT competitor,payload FROM snapshots").all()) out[r.competitor] = JSON.parse(r.payload);
    return out;
  },
};

export const intake = {
  push(items) {
    const st = db().prepare("INSERT OR IGNORE INTO intake(id,payload,seen_at) VALUES(?,?,?)");
    for (const it of items) st.run(it.id ?? crypto.randomUUID(), JSON.stringify(it), now());
  },
  pending() {
    return db().prepare("SELECT id,payload FROM intake").all().map((r) => ({ id: r.id, ...JSON.parse(r.payload) }));
  },
  clear(ids) {
    const st = db().prepare("DELETE FROM intake WHERE id=?");
    for (const id of ids) st.run(id);
  },
};

export const sources = {
  note(name, noisy) {
    db().prepare(`INSERT INTO sources(name,runs,noisy) VALUES(?,1,?) ON CONFLICT(name) DO UPDATE
                  SET runs=runs+1, noisy=noisy+excluded.noisy`).run(name, noisy ? 1 : 0);
    db().prepare(`UPDATE sources SET sample='weekly' WHERE name=? AND runs>=10 AND noisy*1.0/runs>0.9`).run(name);
  },
};

export const findings = {
  record(agent, items, dest) {
    const st = db().prepare("INSERT INTO findings(agent,run_at,severity,confidence,dest,payload) VALUES(?,?,?,?,?,?)");
    tx((d) => { for (const it of items) st.run(agent, now(), it.severity ?? 0, it.confidence ?? 0, dest, JSON.stringify(it)); });
  },
  mark(id, verdict) {
    db().prepare("UPDATE findings SET verdict=? WHERE id=?").run(verdict, id);
  },
  unmarked(agent) {
    return db().prepare("SELECT id, severity FROM findings WHERE agent=? AND verdict IS NULL ORDER BY severity DESC").all(agent);
  },
  distribution(agent) {
    return db().prepare(`SELECT CAST(severity/10 AS INT)*10 AS band, verdict, COUNT(*) n
      FROM findings WHERE agent=? AND verdict IS NOT NULL GROUP BY band, verdict ORDER BY band`).all(agent);
  },
};
