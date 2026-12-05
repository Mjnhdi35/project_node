---
name: codebase-exploration
description: Map the code a task touches - the files to change, the entry points, the patterns to copy, the tests that cover them and the rules that apply - without changing anything. Use after task-analysis, before designing or editing code.
when_to_use: You need to know where a feature, route, schema or bug lives, how a similar thing is already done, or which tests cover an area. Also use for "how does X work in this repo?" questions.
argument-hint: "[area or question]"
---

# Codebase exploration

## Preconditions

- A task brief (from `task-analysis`) or a concrete question.
- Run the `workspace-context` skill first. It names the workspaces and their layout, and says which paths you must never read.

## Procedure

1. For each workspace in the brief, read its `AGENTS.md` (the server's and web's), then **Read** the rule files that apply to it. Use the Read tool: Bash access to a file doesn't load the rules. The other skills use this mapping too:

   | Paths | Rule files in `.claude/rules/` |
   | --- | --- |
   | `apps/server/**` | `server.md`, `nodejs.md`, `typescript.md` |
   | `apps/web/**` | `web.md`, `typescript.md` |
   | `libs/**` | `libs.md`, plus `typescript.md` for `libs/zod` |
   | `*.spec.ts`, `*.e2e-spec.ts`, `vitest.config*.ts` | `testing.md` |
   | `.github/**` | `ci.md` |

   Reading `apps/server/AGENTS.md` also loads the `nestjs-*` skills, which live under `apps/server/`.
2. Find the entry point the task names: a route, a module, a page, a schema. Search with a `path` inside the workspace, never from the repo root.
3. Follow imports from the entry point outward. Read only the files you will change and the files they import.
4. Find the closest existing example of what the task adds (another module, endpoint, schema or page). The change will copy its structure.
5. Find the tests that cover the files to change. Note which acceptance criteria have no test yet.
6. Note each framework skill that applies (`nestjs-*` for the server; for the web, the Next docs under `node_modules/next/dist/docs/`).

## Constraints

- Read-only: no edits, installs or builds.
- Stop as soon as you can name every file to change, with a reason for each. Don't read files "for context".
- Report what you couldn't find. Never guess file paths.

## Output

An **Exploration map** in the reply:

- Files to change: `path:line`, and why
- Files to add: path, modelled on which existing file
- Pattern to follow: the example file and what to copy from it
- Covering tests, and the uncovered criteria
- Rules and skills that apply
- Unknowns
