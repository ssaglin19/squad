# Agents

Seven scheduled agents. Persona voice in `persona.md`, I/O contract in `contract.json`.
Runtime governors in `runtime/`. `npm run lint` enforces the schema rules — CI runs it on every push.

## Rules
- Output schemas are flat. No `oneOf`/`anyOf`. Branching is a field.
- Every output property is required; optional means nullable.
- Every finding carries `observed`, `evidence_excerpt`, `source`, `artifact_hash`.
- Gates have two axes. Confidence below floor routes to `review`, never to `drop`.
- Opportunities carry `kill_criteria`, `open_question`, `review_by`, max 2 extensions.
- Personas assign confidence. Never severity.

## Job seeding and overrides
Scheduled jobs not covered by `cron/entry.mjs` are queued with `node cron/seed.mjs <job-id> [--ref <ref>]`; repeated ticks dedupe on job plus slot ref.
Per-job contract overrides live under `jobs[].overrides` in `config/jobs.json` (`model_class`, `gate`, `credits`, `governor`, `delivery`, `postprocess`, `priority`). `contractForJob()` deep-merges them onto the engine contract; unknown keys fail closed.
