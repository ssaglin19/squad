#!/usr/bin/env node
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AGENTS_DIR = join(ROOT, 'agents');

const REQUIRED_CONTRACT_FIELDS = [
  'id',
  'name',
  'role',
  'stage',
  'version',
  'description',
  'capabilities',
  'inputs',
  'outputs',
  'tools',
  'permissions',
  'handoff'
];

const REQUIRED_PERMISSION_FIELDS = [
  'read',
  'write',
  'spendsCredits',
  'requiresApproval'
];

function fail(errors, message) {
  errors.push(message);
}

function isStringArray(value) {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string' && item.trim().length > 0);
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function lintAgent(name, errors) {
  const dir = join(AGENTS_DIR, name);
  const personaPath = join(dir, 'persona.md');
  const contractPath = join(dir, 'contract.json');

  if (!(await exists(personaPath))) fail(errors, `${name}: missing persona.md`);
  if (!(await exists(contractPath))) fail(errors, `${name}: missing contract.json`);

  let contract;
  try {
    contract = JSON.parse(await readFile(contractPath, 'utf8'));
  } catch (error) {
    fail(errors, `${name}: contract.json is not valid JSON (${error.message})`);
    return;
  }

  for (const field of REQUIRED_CONTRACT_FIELDS) {
    if (!(field in contract)) fail(errors, `${name}: contract.json missing "${field}"`);
  }

  if (contract.id !== name) {
    fail(errors, `${name}: contract id "${contract.id}" does not match directory name`);
  }

  for (const field of ['capabilities', 'inputs', 'outputs', 'tools']) {
    if (!isStringArray(contract[field])) {
      fail(errors, `${name}: contract.${field} must be a non-empty array of strings`);
    }
  }

  if (contract.permissions) {
    for (const field of REQUIRED_PERMISSION_FIELDS) {
      if (!(field in contract.permissions)) fail(errors, `${name}: permissions missing "${field}"`);
    }
    for (const field of ['spendsCredits', 'requiresApproval']) {
      if (typeof contract.permissions[field] !== 'boolean') {
        fail(errors, `${name}: permissions.${field} must be boolean`);
      }
    }
  }

  if (contract.handoff && typeof contract.handoff !== 'string') {
    fail(errors, `${name}: handoff must be a string`);
  }

  if (await exists(personaPath)) {
    const persona = await readFile(personaPath, 'utf8');
    if (!persona.includes(`# ${contract.name}`) && !persona.includes(contract.role)) {
      fail(errors, `${name}: persona.md should identify the agent by name or role`);
    }
    if (persona.trim().length < 120) {
      fail(errors, `${name}: persona.md is too short to be a useful prompt`);
    }
  }
}

async function lintRuntime(errors) {
  for (const file of ['runtime/router.mjs', 'runtime/governor.mjs']) {
    const path = join(ROOT, file);
    if (!(await exists(path))) {
      fail(errors, `missing ${file}`);
      continue;
    }
    const source = await readFile(path, 'utf8');
    if (!/export\s/.test(source)) fail(errors, `${file}: must export at least one symbol`);
  }

  const routerPath = join(ROOT, 'runtime/router.mjs');
  if (await exists(routerPath)) {
    try {
      const { loadAgents } = await import(routerPath);
      const agents = await loadAgents();
      if (agents.length !== (await readdir(AGENTS_DIR)).length) {
        fail(errors, 'runtime/router.mjs: failed to load all agent contracts');
      }
    } catch (error) {
      fail(errors, `runtime/router.mjs failed to import: ${error.message}`);
    }
  }
}

const errors = [];
const entries = await readdir(AGENTS_DIR, { withFileTypes: true });
const agentNames = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

if (agentNames.length === 0) fail(errors, 'agents/: no agent directories found');

const seenIds = new Set();
for (const name of agentNames) {
  await lintAgent(name, errors);
  try {
    const contract = JSON.parse(await readFile(join(AGENTS_DIR, name, 'contract.json'), 'utf8'));
    if (seenIds.has(contract.id)) fail(errors, `duplicate agent id: ${contract.id}`);
    seenIds.add(contract.id);
  } catch {
    // parse error is already reported by lintAgent
  }
}

await lintRuntime(errors);

if (errors.length > 0) {
  console.error(`Lint failed (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Lint passed: ${agentNames.length} agents validated.`);
