#!/usr/bin/env node
// Compares operations in docs/specs/openapi.yaml with Fastify handlers in apps/api/src/routes.
// Usage: node .agents/skills/contract-drift-auditor/scripts/audit.mjs [--json]
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../../../..');
const require = createRequire(path.join(root, 'apps/api/package.json'));
const { parse } = require('yaml');

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];
// `*` = Fastify wildcard, documented in the spec as a single {param}
const norm = (p) =>
  p
    .replace(/\{[^}]+\}/g, ':p')
    .replace(/:[A-Za-z_]+/g, ':p')
    .replace(/\*/g, ':p');

const spec = parse(readFileSync(path.join(root, 'docs/specs/openapi.yaml'), 'utf8'));
const specOps = new Set();
for (const [p, item] of Object.entries(spec.paths ?? {})) {
  for (const m of METHODS) if (item[m]) specOps.add(`${m.toUpperCase()} ${norm(p)}`);
}

const routesDir = path.join(root, 'apps/api/src/routes');
// also routes registered inside encapsulated plugins (`scope.post(...)`)
const re = /\b(?:app|scope)\.(get|post|put|patch|delete)(?:<[^>]*>)?\(\s*['`]([^'`]+)['`]/g;
const apiOps = new Map();
for (const f of readdirSync(routesDir).filter((x) => x.endsWith('.ts'))) {
  const src = readFileSync(path.join(routesDir, f), 'utf8');
  for (const m of src.matchAll(re)) apiOps.set(`${m[1].toUpperCase()} ${norm(m[2])}`, f);
}

const missing = [...specOps].filter((o) => !apiOps.has(o)).sort();
const undocumented = [...apiOps.keys()].filter((o) => !specOps.has(o)).sort();
const result = {
  spec_ops: specOps.size,
  api_ops: apiOps.size,
  missing_in_api: missing,
  undocumented_in_api: undocumented,
};

if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`spec ops: ${specOps.size}, api handlers: ${apiOps.size}`);
  for (const o of missing) console.log(`MISSING_IN_API  ${o}`);
  for (const o of undocumented) console.log(`UNDOCUMENTED    ${o}  (${apiOps.get(o)})`);
  console.log(missing.length + undocumented.length === 0 ? 'PASS: routes match spec' : 'FAIL: drift found');
}
process.exit(missing.length + undocumented.length === 0 ? 0 : 1);
