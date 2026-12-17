import { appendFileSync, writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enqueue } from "./review.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTBOX = join(ROOT, ".outbox");
mkdirSync(OUTBOX, { recursive: true });

function record(name, items, meta = {}) {
  appendFileSync(join(OUTBOX, `${name}.jsonl`), JSON.stringify({
    t: new Date().toISOString(),
    agent: meta.contract?.id ?? null,
    channel: meta.contract?.delivery?.channel ?? null,
    items
  }) + "\n");
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`adapter HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

export const ADAPTERS = {
  async slack(items, meta = {}) {
    const url = process.env.SLACK_WEBHOOK_URL;
    if (url) await postJson(url, { text: `${items.length} item(s) from ${meta.contract?.id ?? "agent"}`, items });
    else record("slack", items, meta);
    return items.length;
  },

  async sheet(items, meta = {}) {
    const url = process.env.SHEET_WEBHOOK_URL;
    if (url) await postJson(url, { rows: items, agent: meta.contract?.id ?? null });
    else record("sheet", items, meta);
    return items.length;
  },

  async issue(items, meta = {}) {
    const token = process.env.GITHUB_TOKEN;
    const repo = process.env.GITHUB_REPOSITORY;
    if (token && repo) {
      const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "User-Agent": "squad-runtime"
        },
        body: JSON.stringify({
          title: `${meta.contract?.id ?? "agent"}: ${items.length} finding(s)`,
          body: JSON.stringify(items, null, 2)
        })
      });
      if (!res.ok) throw new Error(`issue adapter HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    } else {
      record("issue", items, meta);
    }
    return items.length;
  },

  async pr(items, meta = {}) {
    record("pr", items, meta);
    return items.length;
  },

  async store(items, meta = {}) {
    record("store", items, meta);
    return items.length;
  },

  async review(items, meta = {}) {
    const channel = meta.contract?.delivery?.channel?.split(":")[1] ?? "default";
    for (const it of items) enqueue(it, channel);
    return items.length;
  }
};

const dir = ".outbox";

const file = {
  name: "file",
  async recordRollback(proposal, channel) {
    const key = createHash("sha256").update(JSON.stringify(proposal)).digest("hex").slice(0, 16);
    const path = `${dir}/${channel}-${key}.json`;
    return { kind: "file", path, existed: existsSync(path) };
  },
  async send(proposal, channel, token) {
    writeFileSync(token.path, JSON.stringify(proposal, null, 2));
    return { id: token.path };
  },
  async rollback(token) {
    if (!token.existed && existsSync(token.path)) writeFileSync(token.path, "{}");
    return { ok: true };
  },
};

const webhook = {
  name: "webhook",
  async recordRollback(proposal, channel) {
    const res = await fetch(`${process.env.PUBLISH_WEBHOOK}/rollback-token`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PUBLISH_KEY}` },
      body: JSON.stringify({ channel, proposal_hash: createHash("sha256").update(JSON.stringify(proposal)).digest("hex") }),
    });
    if (!res.ok) throw new Error(`rollback token failed: ${res.status}`);
    return res.json();
  },
  async send(proposal, channel, token) {
    const res = await fetch(`${process.env.PUBLISH_WEBHOOK}/send`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PUBLISH_KEY}` },
      body: JSON.stringify({ channel, token, proposal }),
    });
    if (!res.ok) throw new Error(`send failed: ${res.status}`);
    return res.json();
  },
  async rollback(token) {
    const res = await fetch(`${process.env.PUBLISH_WEBHOOK}/rollback`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.PUBLISH_KEY}` },
      body: JSON.stringify(token),
    });
    return { ok: res.ok };
  },
};

export function adapter(name) {
  if (name === "file") return file;
  if (name === "webhook" && process.env.PUBLISH_WEBHOOK && process.env.PUBLISH_KEY) return webhook;
  throw new Error(`adapter unavailable: ${name}`);
}
