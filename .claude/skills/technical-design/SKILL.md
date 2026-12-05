---
name: technical-design
description: Produce a short design note for an M or L task - options with trade-offs, the chosen approach, contracts, data changes, a file plan and a test plan mapped to the acceptance criteria. Use before writing code when the task adds an endpoint, module, schema, dependency or cross-workspace contract.
when_to_use: A task brief is sized M or L, the user asks "how should we build X", or there are several plausible approaches. Skip for S tasks.
argument-hint: "[task]"
---

# Technical design

## Preconditions

- A task brief and an exploration map for the task. Produce them first with `task-analysis` and `codebase-exploration`.
- The task is sized M or L.

## Procedure

1. List the constraints the design must respect. Cite the rule file each comes from; don't copy its text. Typically:
   - `architecture.md`: dependency direction, when code moves into a lib
   - `security.md`
   - the workspace's own rule file
2. Sketch one to three options that meet every acceptance criterion. For each, give the gain, the cost, and the risk. For anything that fits an existing pattern, a single option is enough.
3. Choose one option and say why, in terms of the criteria and the constraints.
4. Specify the contracts:
   - routes, methods and status codes
   - request and response schemas, with their location (in the app, or `libs/zod` when both apps use them)
   - the error cases and the exception each one throws
   - the env vars, each with its default
5. Specify the data changes: tables or columns, the migration, and what happens to existing data.
6. Write the file plan: each file to add or change, in the order you'll do them.
7. Write the test plan: for each acceptance criterion, the test and its level (unit or e2e), following `testing.md`.
8. Write the rollout: migration order, config to set, the steps to back the change out.
9. For an **L** task, stop and ask the user to approve the design before any code is written. For an **M** task, go on to the next skill unless the user asked to review the design first.

## Constraints

- Write no code beyond schema or signature sketches.
- Design only what the acceptance criteria need. Leave out speculative extension points and generic abstractions.
- A new dependency is proposed with what it replaces, and is checked against `.claude/rules/dependencies.md`.

## Output

A **Design note** in the reply:

- Constraints
- Options and decision
- Contracts
- Data
- File plan
- Test plan (criterion → test)
- Rollout and rollback
- Open risks

For L tasks, end with an explicit approval request.
