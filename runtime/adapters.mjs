import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enqueueReview } from "./review.mjs";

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
    enqueueReview(items, meta);
    return items.length;
  }
};
