---
name: planning
description: Plan a complex change before writing code - goal, testable acceptance criteria, scope, risks, the options with their trade-offs, contracts and data changes, and a file and test plan - then stop for the user's go-ahead. Use for changes to architecture, auth, the database schema, security, dependencies or contracts between apps, or when the user asks how something should be built.
argument-hint: "[task]"
---

# Planning

A plan the user can approve in a few minutes. It lives in the reply, not in files.

## Procedure

1. Read only what you need to plan: the workspace's `AGENTS.md`, the files the change touches and the ones they import, and the closest existing example of what you'll add. For the server, load the matching `nestjs-*` skill.
2. Ask the questions whose answer changes what you build, in one `AskUserQuestion` call. For everything else, state the default you'll use.
3. Write the plan:
   - **Goal**: one sentence, in the user's terms.
   - **Acceptance criteria**: numbered `AC-n`, each an observable result a test or a command can check (a status code, a body, a rendered element, a command's output).
   - **Scope**: in scope; out of scope (what you'll report instead of changing); the workspaces touched.
   - **Options**: one to three, each with its gain, cost and risk, and the one you chose and why. One option is enough when an existing pattern fits.
   - **Contracts and data**: routes and status codes, schemas and where they live, env vars and their defaults, dependencies, migrations and what happens to existing data.
   - **Files**: each file to add or change, in order.
   - **Tests**: each AC mapped to a test and its level (unit or e2e), per `testing.md`.
   - **Risks and rollback**: what can go wrong, and how to back the change out.
4. Stop and ask the user to approve the plan. Start coding only after they agree. If the plan changes afterwards (a new file outside the list, a new dependency, contract or risk), say what changed and ask again.

## Constraints

- No code beyond schema or signature sketches.
- Plan only what the acceptance criteria need: no speculative extension points or generic abstractions.
- A new dependency names what it replaces and is checked against `dependencies.md`.
