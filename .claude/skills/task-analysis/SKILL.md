---
name: task-analysis
description: Turn an engineering request into a task brief - testable acceptance criteria, scope, affected workspaces, size class S/M/L and blocking questions - without exploring or changing code. The requirements stage of swe-orchestrator.
when_to_use: 'The user asks only to scope, clarify, estimate or break down a request ("what would it take to...", "write acceptance criteria for..."), or swe-orchestrator starts a task. A request to build or fix something goes to swe-orchestrator, which runs this first.'
argument-hint: "[request]"
---

# Task analysis

## Preconditions

- A request from the user (`$ARGUMENTS`, or the latest message).
- Nothing has been changed for this task yet.

## Procedure

1. Restate the goal in one sentence, in the user's terms: who gets what.
2. List the acceptance criteria. Each one names an observable result a test or a command can check: a status code, a response body, a rendered element, a log line. Rewrite any criterion that can't be checked.
3. Split the scope into in scope and out of scope. Anything you'd like to improve along the way goes under out of scope (see `.claude/rules/maintainability.md`).
4. Name the workspaces it touches, using the table in `CLAUDE.md`. A contract between two workspaces counts as touching both.
5. Assign a size class:
   - **S**: one workspace, no change to a contract, schema, dependency or env var, about 3 files or fewer.
   - **M**: one workspace with a new endpoint, module, env var or lib export.
   - **L**: anything that crosses workspaces, adds a dependency, changes a database schema or a public contract, or touches auth, secrets or CI.
6. List the risks: data loss, security (`.claude/rules/security.md`), breaking a consumer, and migrations.
7. List the open questions. Mark each one as either:
   - **blocking**: the answer changes what you build
   - **assumed**: there is a sensible default, which you state
8. Ask the blocking questions in one `AskUserQuestion` call. Proceed on the stated assumptions for the rest.

## Constraints

- Read only what you need to size the task. Exploration is the next skill's job.
- Don't propose a solution here.
- One clarification round at most. If a blocking question remains after it, stop and report.

## Output

A **Task brief** in the reply, with these headings:

- Goal
- Acceptance criteria (numbered)
- In scope / Out of scope
- Workspaces
- Size (S/M/L) and why
- Risks
- Assumptions
- Blocking questions (or "none")
