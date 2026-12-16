# Squad

A practical template for building a **company-operating agent**: one primary agent, a versioned skill library, typed tools, durable company state, background routines, approval gates, and evaluations.

This is a distilled architecture pattern, not a framework runtime. Copy the layout, replace the examples, and connect your own tool server.

## Architecture in one line

```text
host agent + skills (prompt code) + typed tools (MCP/API) + durable company state + scheduled routines + approvals + evals
```

## Core ideas

- **One primary agent**, not a swarm of persistent agents.
- **Skills are files**, loaded on demand instead of one giant system prompt.
- **Tools are remote and typed** — expose them over MCP and/or REST so any host can use them.
- **Company state is pre-hydrated** into each run: profile, resources, tasks, events, Library docs, routines, budgets.
- **Background agents are routine runs** — scheduled or event-triggered sessions of the same agent.
- **Humans approve** money-moving, publishing, outbound, and destructive actions.
- **Everything is observable** — run IDs, tool traces, events, cost attribution, evals.

## Repository map

```text
.
├── README.md
├── package.json
├── .github/workflows/lint.yml
├── agents/
│   ├── audit/{persona.md,contract.json}
│   ├── researcher/{persona.md,contract.json}
│   ├── competitor-analyst/{persona.md,contract.json}
│   ├── pricing-analyst/{persona.md,contract.json}
│   ├── watcher/{persona.md,contract.json}
│   ├── gap-analyst/{persona.md,contract.json}
│   └── seo/{persona.md,contract.json}
├── runtime/
│   ├── governor.mjs             # budget, tier, and approval gates
│   └── router.mjs               # task-to-agent routing
├── scripts/
│   └── lint.mjs                 # structure and contract validation
├── docs/
│   └── agent-template.md        # detailed architecture and implementation guide
└── templates/
    └── agent/
        ├── prompts/
        │   └── persona.md       # short base persona
        ├── skills/
        │   ├── core/SKILL.md    # shared operating rules
        │   └── daily-check/SKILL.md
        ├── routines/
        │   └── example-routine.json
        ├── tools/
        │   └── example-tool.schema.json
        └── evals/
            └── golden-task.md
```

## Included agent roles

| Agent | Stage | Responsibility | Hands off to |
|---|---|---|---|
| `audit` | audit | Baseline website, offer, brand, and readiness findings | `researcher` |
| `researcher` | research | Source-backed market and topic briefs | `competitor-analyst` |
| `competitor-analyst` | competitor-analysis | Competitor discovery, profiles, positioning map | `pricing-analyst` |
| `pricing-analyst` | pricing | Extract, normalize, and compare pricing | `gap-analyst` |
| `watcher` | monitoring | Detect meaningful changes and create alerts | `gap-analyst` |
| `gap-analyst` | gap | Rank gaps and define measurable opportunities | `seo` |
| `seo` | seo | Keyword research, page audits, content briefs | `audit` |

## Quick start

```bash
npm run lint
node runtime/router.mjs researcher --capability market-research
```

The router scores contracts against a task's stage, capabilities, and prompt text. The governor evaluates spend, tier gates, destructive actions, and approval requirements before a task runs.

## The seven layers

| Layer | What it owns |
|---|---|
| **Persona** | Voice, boundaries, tool-use rules, how to speak to the user |
| **Skills** | On-demand procedures: how to do a class of work |
| **Tools** | Typed actions and reads over MCP/REST/CLI |
| **State** | Company, resources, Library, tasks, goals, events, routines, runs |
| **Runtime** | Foreground chat sessions and background routine sessions |
| **Governance** | Approvals, budgets, permissions, idempotency, audit log |
| **Evals** | Golden tasks, regression suites, success/cost/latency metrics |

## What to build first

1. Tool server with 10–15 typed tools.
2. One short persona prompt.
3. Three skills: `core`, `daily-check`, and one domain skill.
4. State tables for company, Library, tasks, events, routines, runs.
5. Foreground chat session plus one scheduled routine.
6. Approval/budget gate for spend, outbound, publish, and deploy.
7. Ten golden evals before expanding the skill catalog.

See [`docs/agent-template.md`](docs/agent-template.md) for the full breakdown and [`templates/agent/`](templates/agent/) for copyable starter files.
