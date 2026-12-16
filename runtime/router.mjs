import { readdir, readFile } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_AGENTS_DIR = join(ROOT, 'agents');

function normalize(value) {
  return String(value ?? '').trim().toLowerCase();
}

function uniqueStrings(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(normalize).filter(Boolean))];
}

export async function loadAgents(agentsDir = DEFAULT_AGENTS_DIR) {
  const entries = await readdir(agentsDir, { withFileTypes: true });
  const agents = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const contractPath = join(agentsDir, entry.name, 'contract.json');
    const contract = JSON.parse(await readFile(contractPath, 'utf8'));
    agents.push({
      id: contract.id ?? entry.name,
      dir: entry.name,
      contract
    });
  }

  return agents.sort((a, b) => a.id.localeCompare(b.id));
}

export function scoreAgent(agent, task = {}) {
  const contract = agent.contract;
  const taskCapabilities = uniqueStrings(task.capabilities);
  const taskStage = normalize(task.stage ?? task.kind ?? task.type);
  const taskAgent = normalize(task.agent ?? task.agentId);
  const agentCapabilities = uniqueStrings(contract.capabilities);
  const reasons = [];

  let score = 0;

  if (taskAgent && taskAgent === normalize(agent.id)) {
    score += 1000;
    reasons.push('explicit agent match');
  }

  if (taskStage && taskStage === normalize(contract.stage)) {
    score += 100;
    reasons.push(`stage match: ${contract.stage}`);
  }

  if (taskStage && normalize(contract.role).includes(taskStage)) {
    score += 25;
    reasons.push(`role match: ${taskStage}`);
  }

  const overlap = taskCapabilities.filter((capability) => agentCapabilities.includes(capability));
  if (overlap.length > 0) {
    score += overlap.length * 20;
    reasons.push(`capability overlap: ${overlap.join(', ')}`);
  }

  const haystack = normalize([
    contract.name,
    contract.role,
    contract.description,
    ...contract.capabilities,
    ...(contract.inputs ?? []),
    ...(contract.outputs ?? [])
  ].join(' '));

  const tokens = uniqueStrings([
    ...uniqueStrings(task.capabilities),
    ...normalize(task.prompt ?? task.objective ?? '').split(/[^a-z0-9-]+/).filter((token) => token.length > 2)
  ]);

  const matches = tokens.filter((token) => haystack.includes(token));
  if (matches.length > 0) {
    score += Math.min(matches.length, 10) * 2;
    reasons.push(`keyword overlap: ${matches.slice(0, 5).join(', ')}`);
  }

  return { score, reasons };
}

export function routeTask(task, agents) {
  if (!Array.isArray(agents) || agents.length === 0) {
    throw new Error('routeTask requires at least one loaded agent');
  }

  const ranked = agents
    .map((agent) => ({ agent, ...scoreAgent(agent, task) }))
    .sort((a, b) => b.score - a.score || a.agent.id.localeCompare(b.agent.id));

  if (ranked[0].score <= 0) {
    throw new Error(`No agent matched task: ${JSON.stringify(task)}`);
  }

  return ranked[0];
}

export async function route(task, agentsDir = DEFAULT_AGENTS_DIR) {
  const agents = await loadAgents(agentsDir);
  return routeTask(task, agents);
}

async function main() {
  const [taskArg, ...rest] = process.argv.slice(2);
  if (!taskArg) {
    console.error('Usage: node runtime/router.mjs <agent-id|stage|prompt>');
    process.exit(1);
  }

  const task = rest.includes('--capability')
    ? { agent: taskArg, capabilities: rest.filter((value) => value !== '--capability') }
    : { prompt: [taskArg, ...rest].join(' ') };

  const result = await route(task);
  console.log(JSON.stringify({
    agent: result.agent.id,
    score: result.score,
    reasons: result.reasons,
    contract: result.agent.contract
  }, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
