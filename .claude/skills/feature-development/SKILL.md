---
name: feature-development
description: Implement an already-planned change - code, tests and docs together - and verify it against the definition of done in CLAUDE.md. The implementation stage of swe-orchestrator for features, endpoints, pages, schemas and refactors.
when_to_use: 'A task brief and exploration map exist (plus an approved design note for L tasks) and the next step is editing code, or the user hands over a plan and says to implement it. A fresh "add X" request goes to swe-orchestrator first.'
argument-hint: "[task]"
---

# Feature development

## Preconditions

- You are on a feature branch, not `develop` or `main` (`.claude/rules/git.md`). If not, create one with the `git-workflow` skill.
- A task brief, and an exploration map. For an M or L task, a design note too; an L design must be approved by the user.
## Procedure

1. Run `yarn build:libs`, so the apps compile against the current libs.
2. **Read** the rule files for every path you'll touch, using the rule mapping table in `codebase-exploration`, so the path-specific rules are in context. Then load the `complete-code` skill and the workspace's framework skill. For the server, that's `nestjs-feature`, `nestjs-data` or `nestjs-auth`. Those skills load only after a file under `apps/server/` has been read, so read `apps/server/AGENTS.md` first.
3. Work through the file plan in small slices. Each slice is a change plus its test (`test-engineering`), and leaves the workspace compiling.
4. Keep the docs true as you go: env vars, `CLAUDE.md` and READMEs, per `maintainability.md`.
5. After changing a lib, run `yarn build:libs` before the apps' checks.
6. Run the definition of done from `CLAUDE.md` for each workspace you touched, then each `Check:` line from the rule files you read. Fix every failure.
7. For an endpoint or page, run the app and exercise the main path and one error path. Stop the server by its PID afterwards.
8. Review your diff with `change-review` and fix what it reports. Under `swe-orchestrator`, skip this step: its review stage runs next.

## Constraints

- Only the files in the plan change. Anything else you notice goes under follow-ups.
- Stop and report rather than stubbing anything: a missing decision, a failing check you can't fix, or work outside the plan.
- Don't commit, push or open a PR unless asked; that is `pr-preparation`.

## Output

A **Change report** in the reply:

- What changed, per workspace, with file links
- Acceptance criteria → how each one was verified
- Commands run and their results (lint, typecheck, test, format, the rule checks)
- Deviations from the design, and why
- Follow-ups not done
