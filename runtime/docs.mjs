import { db, tx } from "./db/index.mjs";

const MAX_CHUNK = 800;

export function chunk(body) {
  const paras = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  let buf = "";
  for (const p of paras) {
    if ((buf + "\n\n" + p).length > MAX_CHUNK && buf) { out.push(buf); buf = p; }
    else buf = buf ? `${buf}\n\n${p}` : p;
  }
  if (buf) out.push(buf);
  return out;
}

export function ensureFts() {
  try {
    db().exec("CREATE VIRTUAL TABLE IF NOT EXISTS doc_chunks USING fts5(doc_id UNINDEXED, text)");
    return true;
  } catch {
    db().exec("CREATE TABLE IF NOT EXISTS doc_chunks(doc_id TEXT, text TEXT)");
    return false;
  }
}

export function indexDoc({ id, title, url, body }) {
  const fts = ensureFts();
  const now = new Date().toISOString();
  tx((d) => {
    d.prepare(`INSERT INTO docs(id,title,url,updated_at) VALUES(?,?,?,?)
               ON CONFLICT(id) DO UPDATE SET title=excluded.title, url=excluded.url, updated_at=excluded.updated_at`)
      .run(id, title, url, now);
    d.prepare("DELETE FROM doc_chunks WHERE doc_id=?").run(id);
    const st = d.prepare("INSERT INTO doc_chunks(doc_id,text) VALUES(?,?)");
    for (const c of chunk(body)) st.run(id, c);
  });
  return { id, chunks: chunk(body).length, fts };
}

const quote = (t) => t.replace(/["*]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 8)
  .map((w) => `"${w}"`).join(" OR ");

export function search(query, k = 5) {
  const q = quote(query);
  if (!q) return [];
  ensureFts();
  try {
    return db().prepare(`SELECT c.doc_id, c.text, bm25(doc_chunks) AS rank, d.title, d.url
      FROM doc_chunks c JOIN docs d ON d.id = c.doc_id
      WHERE doc_chunks MATCH ? ORDER BY rank LIMIT ?`).all(q, k);
  } catch {
    try {
      return db().prepare(`SELECT c.doc_id, c.text, 0 AS rank, d.title, d.url
        FROM doc_chunks c JOIN docs d ON d.id = c.doc_id
        WHERE c.text LIKE ? LIMIT ?`).all(`%${query.slice(0, 60)}%`, k);
    } catch { return []; }
  }
}

export function contextFor(ticket, k = 5) {
  const hits = search(`${ticket.subject} ${ticket.body}`, k);
  const seen = new Map();
  for (const h of hits) if (!seen.has(h.doc_id)) seen.set(h.doc_id, { id: h.doc_id, title: h.title, url: h.url, excerpt: h.text.slice(0, 600) });
  return [...seen.values()];
}
