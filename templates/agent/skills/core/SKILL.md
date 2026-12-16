---
name: core-company-work
description: Shared rules for working on a connected company. Use for company status, planning, research, operations, or any company-scoped task.
---

# Core company work

## Resolve the company

- If the account has one company, use it.
- If there are several, call `company_memberships_list`, match the company the user named, and pass its `org_id` as `company_id` on every company-scoped call.
- Never ask the user for an internal company ID. Ask by company name only when the match is ambiguous.

## Work from state

1. Read the pre-hydrated `<company_state_snapshot>` first.
2. Read only the detail you need. Do not load the entire database or task history.
3. Pick the relevant skill for the task and follow its procedure.
4. Check state before any write, publish, send, deploy, or spending action.
5. Do the smallest complete unit of work. Record the result where the next run can find it: task update, event, or Library file.

## Tool failure protocol

- If a tool is unavailable, skip that step and say what is missing.
- If a call returns `next_steps`, follow the permitted next step.
- If a write may have succeeded, read the saved state before retrying.
- Reuse the original `idempotency_key` only for an identical retry.
- Never retry a failed money-moving call.

## Reporting

- Lead with what changed or what matters.
- Use tool-result `brief.headline`, `brief.then`, `notice`, and `message` when present.
- Preserve required notices verbatim.
- Link to the most specific returned human view. Do not invent paths.
- End with one practical next step.
- Record progress with `events_post` when the task is long-running or another agent will pick it up.
