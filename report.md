# Agent build spec

Seven scheduled agents with voice, evidence, and governors. This document is the contract
between the design and the implementation. Read the invariants before writing code.

## What this is

A single pipeline with seven roles. Not a fleet of independent agents — one intake path,
one router, one model pool, seven (task, handoff, cadence) triples. Vyera shipped 27 roles
this way; seven covers the loop from intake to opportunity without the redundancy.

Flow: `watcher` and `researcher` take intake. `audit` and `pricing-analyst` establish facts
about a surface. `competitor-analyst` diffs against prior state. `gap-analyst` synthesises
opportunities. `seo` proposes structural fixes. Every role writes through the same governor
and the same evidence check.

## What this is not

Not a 27-agent port. No per-agent orchestration graph. No agent-to-agent calls — handoffs
happen through stored records and a shared field vocabulary (`pricing`, `tier`, `positioning`,
`integration`, `hiring`), so no agent needs to know another exists.

## Layout

```
agents/<role>/{persona.md,contract.json}
runtime/{state,governor,router,validate,artifacts,retention,sweeper,review,invoke,run}.mjs
scripts/lint.mjs
report.md
```

`persona.md` is voice only, injected into the system prompt. `contract.json` is the I/O,
the gate, the cadence, the ceiling. Nothing procedural lives in the persona.

## Roles

| role | class | cadence | gate | destination |
|---|---|---|---|---|
| audit | judge | Mon 06:00 | 70 / 0.6 | issue:web-backlog |
| researcher | extract | wkdy 05:00 | 0 / 0.75 | store:snapshots |
| competitor-analyst | synthesise | wkdy 07:00 | 70 / 0.6 | slack:#competitor-watch |
| pricing-analyst | judge | Mon 08:00 | 50 / 0.5 | sheet:pricing |
| watcher | extract | hourly | 55 / 0.5 | slack:#watch |
| gap-analyst | synthesise | 1st, 09:00 | 70 / 0.75 | issue:growth-backlog (approval) |
| seo | extract | Wed 06:00 | 70 / 1.0 | pr:seo-proposals (approval) |

`audit` and `seo` share a crawl. `researcher` output is `competitor-analyst` input.
`pricing-analyst` and `audit` output are `gap-analyst` input.

## Invariants

1. Output schemas are flat. No `oneOf`, no `anyOf`. Branching is a field.
2. Every output property is `required`. Optional means `["type", "null"]`.
3. Every finding carries `observed`, `evidence_excerpt`, `source`, `artifact_hash`, `fetched_at`.
4. `observed` is literal or empty. Prose is not an observation.
5. Evidence failing verification demotes to `review`. It never drops.
6. Gates have two axes. Confidence below floor routes to `review`, never `drop`.
7. Personas assign `confidence`. They never assign severity.
8. Every opportunity carries `kill_criteria`, `open_question`, `review_by`, max 2 extensions.
9. Ceilings are pre-flight. A post-hoc ceiling is a receipt.

Enforced by `scripts/lint.mjs` (14 rules, CI on every push) and by `runtime/`.

## Runtime

| module | enforces |
|---|---|
| `governor.mjs` | model class, pre-flight estimate, reservation, priority deferral, breaker, source share cap, digest mode |
| `router.mjs` | two-axis matrix, verbatim evidence check, retirement sweep |
| `retention.mjs` | 30-day archive, 90-day delete, pinned-evidence protection |
| `sweeper.mjs` | retirement on kill criteria, 45-day lifetime cap, over/under-production signal |
| `validate.mjs` | schema subset: type, required, enum, bounds, pattern, additionalProperties |
| `run.mjs` | admit → invoke → validate → settle → route → adapt |

Settle happens before route. A run that produces rubbish is still billed, otherwise a broken
agent is free and the breaker never fires.

## Defect ledger

Eight defects in the reference implementation, each with a mechanical guard.

| # | defect | fix | guard |
|---|---|---|---|
| 1 | `observed_price` absent, not null | flat schema, null on unused branch | `nullable props declare null` |
| 2 | `triangulation_signals` null on direct branch | array always, empty on direct | `output must not use oneOf/anyOf` |
| 3 | no confidence axis | two-axis gate, three destinations | `gate has both axes` |
| 4 | no observed/expected | evidence triple, verbatim check | `observed in required` |
| 5 | no source URLs | `source` + `artifact_hash` required | `source in required` |
| 6 | nothing retired | kill criteria + lifetime cap + sweeper | `opps capped at 2 extensions` |
| 7 | no volume control | share cap, rate breaker, digest mode | runtime |
| 8 | no credit ceiling | class lock, pre-flight estimate, pool, breaker | runtime |

## Ceilings

Pool 400/day, 8,000/month, alarm at 70%. Priority 1 never defers, 2 defers under 25%
remaining, 3 under 50%. Breaker suspends after 3 consecutive 2× overruns.

**Set every ceiling to 10× for month one.** They are derived from guesses, and the reference
implementation returned `tokens_used: null` so there is no measured baseline. Tighten against
the first invoice, not against this document.

## Build order

1. `invoke` — model call, class-restricted, returns parsed JSON
2. Cron entry per agent, input assembly
3. Delivery adapters with real credentials
4. Review queue UI or channel
5. Crawler for `audit`/`seo` (robots-aware for depth, direct-fetch for money paths)
6. Backfill three weeks at gate 0, then set gates from the score distribution

## Open questions

- Crawler: own implementation or vendor? Own needs a headless browser for JS-rendered pricing.
- Review queue: Slack thread, issue label, or a table? Volume is ~10/run worst case.
- `invoke`: which model per class? The class abstraction assumes price separation that needs checking.
- Multi-tenant or single-site? Contracts assume one `origin` per run.

## Acceptance

- `npm run lint` clean, `npm test` green
- Fabricated evidence cannot reach a delivery channel (proven by spy tests)
- Reordering `run()` so delivery precedes routing fails the suite
- A 3× overrun suspends the agent
- 5 silent days switches the agent to digest mode
- An opportunity past `review_by` retires or reaffirms, never lingers
- No persona contains the word "severity" in an assignment
