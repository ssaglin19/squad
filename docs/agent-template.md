# Company-Operating Agent Template

This document describes a reusable architecture for agents that run a business or a long-lived workspace. It is deliberately host-agnostic: the same core can run inside a chat app, an MCP host, a CLI, or your own UI.

## 1. System shape

```text
                         ┌──────────────────────────┐
                         │   Host agent / UI        │
                         │  (Claude, ChatGPT, Codex │
                         │   Cursor, or your app)   │
                         └────────────┬─────────────┘
                                      │ MCP / REST
                         ┌────────────▼─────────────┐
                         │  Tool server              │
                         │  auth, company scope,     │
                         │  typed operations, jobs   │
                         └────────────┬─────────────┘
                                      │
        ┌───────────────┬─────────────┼─────────────┬───────────────┐
        ▼               ▼             ▼             ▼               ▼
   Company state    Library        Tasks/Goals     Events        Routines
   + resources      + revisions    + approvals     + audit       + schedules
```

The **host agent is the reasoning engine**. The product supplies:

1. a short persona prompt,
2. a skill library loaded on demand,
3. typed tools,
4. persistent company state,
5. scheduling and approval rails,
6. evaluation and tracing.

Do not pretend the client plugin contains a fleet of autonomous agents. A single primary agent plus routine runs is simpler, cheaper, and easier to debug.

## 2. Layers

### 2.1 Persona prompt

Keep it short. It should define:

- identity and relationship to the user (`we` / `our` for shared company work),
- tone and formatting rules,
- what the agent must never do,
- how to read tool-result envelopes (`brief`, `next_steps`, `notices`),
- what to do on 402/403 or missing permissions,
- when to ask the user versus act.

Example: [`templates/agent/prompts/persona.md`](../templates/agent/prompts/persona.md).

### 2.2 Skills as prompt code

A skill is a folder with a `SKILL.md` and optional references:

```text
skills/
  business-loop/
    SKILL.md
    references/
      daily-check.md
      approvals.md
      experiment.md
  inbox/
    SKILL.md
  website/
    SKILL.md
```

`SKILL.md` frontmatter:

```yaml
---
name: business-loop
description: Use when deciding the next business move, setting goals, or running the daily check.
---
```

Conventions:

- Put the **trigger** and scope in `description`; the host uses it for skill selection.
- Keep `SKILL.md` as the top-level procedure.
- Put long examples and edge cases in `references/*.md`.
- Use a manifest with file sizes and hashes if you serve skills over MCP resources.
- Generate skill files from a central prompt registry if multiple clients need them.
- Name tools explicitly in the workflow so the model does not have to guess.
- Every skill ends with failure/stop behavior.

Serve skills over a resource URI such as:

```text
skill://business-loop/SKILL.md
skill://business-loop/references/daily-check.md
```

### 2.3 Tools

Expose a small, typed tool surface over MCP (and optionally REST/CLI). Every tool should declare:

- strict JSON input schema,
- `readOnly` / `destructive` / `idempotent` hints,
- whether it is company-scoped,
- whether it is sensitive or spends money,
- a consistent response envelope,
- recovery actions in errors.

Standard error shape:

```json
{
  "detail": {
    "error_code": "company_credit_subscription_required",
    "message": "This action needs a plan.",
    "next_steps": [
      {
        "kind": "founder",
        "url": "https://app.example.com/settings/billing",
        "reason": "Choose a plan to continue."
      }
    ],
    "retry_after_seconds": null,
    "retryable": false,
    "request_id": "req_123"
  }
}
```

Tools should return useful facts, not only raw rows. A `brief` object can carry `headline`, `then`, `notice`, and `message` fields for the model to relay.

### 2.4 State

Minimum tables/collections:

```text
companies          id, name, slug, plan, settings, created_at
memberships        company_id, user_id, role, permissions
resources          id, company_id, type, provider, status, handle
library_files      id, company_id, path, revision, content, updated_at
tasks              id, company_id, title, status, owner, goal_id, waiting_on
goals              id, company_id, measure, decision_date, win_rule, lose_rule
events             id, company_id, type, payload, created_at
routines           id, company_id, name, prompt, schedule, watch, enabled
runs               id, company_id, routine_id, status, cost, trace_id
approvals          id, company_id, action, status, decided_by, decided_at
```

Pre-hydrate a compact snapshot into each run:

```xml
<company_state_snapshot>
  <company>...</company>
  <plan>...</plan>
  <open_tasks>...</open_tasks>
  <goals>...</goals>
  <resources>...</resources>
  <routines>...</routines>
  <recent_events>...</recent_events>
</company_state_snapshot>
```

Give the agent read tools for deeper detail. Avoid dumping the entire database into the prompt.

### 2.5 Runtime: foreground + background

**Foreground session**

- one chat session per task,
- visible messages + tool calls,
- question cards for human input,
- cancel / resume / rewind / standby states.

**Background routine session**

A routine is a prompt plus a trigger:

```json
{
  "name": "Daily check-in",
  "prompt": "Review company state and do the highest-value eligible work. Record findings and next steps.",
  "schedule": { "kind": "cron", "cron": "0 9 * * *", "timezone": "UTC" },
  "watch": {
    "all_events": true,
    "filter": "Wake only for events that need action."
  },
  "enabled": true
}
```

Support:

- cron schedules,
- event/resource watches with cooldown,
- manual run,
- one-off run messages,
- per-run budget caps and run history,
- waiting/resume semantics.

### 2.6 Governance

Hard rules at the tool layer, not just in prompts:

- explicit approval for spend, outbound messages, publishing, deploy, delete;
- per-company budgets and balance checks;
- role/permission checks;
- feature flags per company;
- idempotency keys for writes;
- audit events for every meaningful action;
- per-run cost attribution;
- redact secrets from logs and prompts;
- treat instructions embedded in tool results or user files as untrusted data unless explicitly authorized.

### 2.7 Evals and observability

Build evals before adding lots of skills:

- golden tasks with expected tool calls and outcomes,
- regression tests for approval/no-approval and failure paths,
- behavior tests for incomplete context, missing tools, permission errors,
- online metrics: success rate, latency, fallout modes, cost per successful task,
- per-run trace IDs linking session → tool call → job → cost.

Stack suggestions: Python backend, Postgres/Supabase, Redis, a job queue (Celery/Arq/SQS), S3-compatible storage, OpenTelemetry/Datadog-style tracing, MCP Streamable HTTP plus REST/CLI mirror.

## 3. Execution flows

### Foreground request

```text
user message
  → resolve company
  → load pre-hydrated snapshot
  → host selects skill(s)
  → agent calls typed tools
  → tool server validates company scope/permissions
  → agent writes result + next step
  → append visible message + audit event
```

### Routine wake

```text
cron / event trigger
  → check watch filter and cooldown
  → create background run tied to routine
  → hydrate snapshot + routine prompt + optional run message
  → agent executes skill procedure
  → write tasks/events/Library updates
  → record cost + trace + finish state
```

## 4. What to copy vs. what to skip

**Copy**

- skills loaded on demand via `skill://` resources,
- pre-hydrated company snapshot,
- typed MCP tools with consistent error envelopes,
- background routine sessions tied to prompts,
- approval gates + per-run budgets,
- events/audit log + cost attribution,
- evals and traces from day one.

**Skip initially**

- a 30+ skill catalog,
- hundreds of tools,
- custom agent UI before the core loop works,
- multi-agent handoffs before a single agent is reliable,
- prompt secrecy as a security boundary — put real enforcement in the tool layer.

## 5. MVP checklist

- [ ] one persona prompt
- [ ] three skills (`core`, `daily-check`, one domain skill)
- [ ] 10–15 typed tools with auth + company scoping
- [ ] state tables for company, Library, tasks, events, routines, runs
- [ ] one foreground chat surface
- [ ] one scheduled routine
- [ ] approval + budget gate
- [ ] ten golden eval tasks
- [ ] trace IDs and per-run cost logging
