# Backfill

Three weeks of open gates, then derive. Nothing is delivered during backfill — read the log.

## 1. Configure
- `config/targets.json`: real origin, money paths, competitors
- `MODEL_BASE_URL`, `MODEL_API_KEY`, `MODEL_EXTRACT`, `MODEL_JUDGE`, `MODEL_SYNTHESISE`
- Set `BACKFILL=1` in the cron environment for the three weeks
- Set every `credits.*` and the pool to 10x

## 2. Preflight and open the gates
```
node scripts/preflight.mjs
node scripts/gates.mjs backfill
```
Fix every `FAIL` before the first tick; `warn` lines are expected until docs/corpus and pool exist.
min_severity 0, min_confidence 1.0 — so the matrix routes everything to `deliver` or `sheet`, and nothing hides in `review`.

## 3. Feed
```
node cron/intake.mjs < items.jsonl
```
One JSON object per line: `url`, `source`, `published_at`, `title`, `body`. Re-feeding is safe.

## 4. Run
Cron as configured, three weeks. `cron/entry.mjs` is idempotent per hour via the lock.

## 5. Mark
```
node scripts/mark.mjs watcher 20
node scripts/mark-one.mjs 41 useful
```
Twenty at a time, highest severity first. `useful` means you'd have acted. Two hundred marks is enough for a stable curve.

## 6. Derive
```
node scripts/calibrate.mjs watcher
```
Reads the histogram, reports precision per band, suggests the lowest band clearing 0.70 with at least five samples.

## 7. Close
Set `min_severity` from the suggestion, `min_confidence` back to the contract default, `node scripts/gates.mjs restore` for the rest, and unset `BACKFILL`.

## 8. Tighten ceilings
Divide the observed month's spend by your target and scale the pool. Leave the breaker alone — if it fired twice on one agent, it's wrong, not the agent.
