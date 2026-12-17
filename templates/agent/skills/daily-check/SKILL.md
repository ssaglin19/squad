---
name: daily-check
description: Use for a scheduled company check-in, a goal review, or deciding the next business move. Works from the company snapshot and records concrete follow-ups.
---

# Daily check

## Inputs

- `<company_state_snapshot>`: company profile, plan and balance, open tasks, goals, resources, routines, recent events.
- Optional `<work_selection>`: what work is eligible in this run.
- Inlined Library docs such as `general/current_goals.md` and `general/approval_rules.md`.

## Procedure

1. Read the snapshot and identify any active restrictions or budget limits.
2. Check open tasks and active goals. Prefer continuing work already in progress.
3. If new events need a response, handle the customer/lead/broken thing first.
4. If no urgent work exists, pick one concrete business-moving action from the active goals.
5. Take the action only if it is within the approval policy and budget.
6. Record the outcome with `tasks_update` or `tasks_create`; post a summary event if other runs need to know.
7. End with a short report: what you did, what changed, what needs the founder, and the next check.

## Stop conditions

- No eligible work and no new events: end with no report.
- A required approval is missing: create an approval task and stop.
- A budget or plan gate blocks the action: report the gate and link to the returned action URL.
- A tool is unavailable: skip the step and report what was skipped.
