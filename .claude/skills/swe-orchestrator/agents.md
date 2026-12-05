# Delegation to subagents

The orchestrator is the main conversation running `swe-orchestrator`. It owns the workflow, the user conversation and git. Subagents in `.claude/agents/` do the stage work; none of them has the `Agent` tool, so none can delegate further.

## Roster

| Agent | Stages | Tools | Writes |
| --- | --- | --- | --- |
| `task-analyst` | 2 requirements | Read, Grep, Glob | nothing |
| `architect` | 3 investigation, 4 design | Read, Grep, Glob, Skill | nothing |
| `test-engineer` | 7 implementation (red), 8 testing (green) | Read, Edit, Write, Grep, Glob, Bash, Skill | test files in its write set |
| `implementer` | 7 implementation, 9 review fixes | Read, Edit, Write, Grep, Glob, Bash, Skill | production files in its write set |
| `code-reviewer` | 9 review | Read, Grep, Glob | nothing |
| `security-reviewer` | 9 review | Read, Grep, Glob | nothing |

A reviewer's read-only status is enforced by its tool list: without Write, Edit or Bash it has no way to change a file.

## When to delegate

| Size | Delegate | Do inline |
| --- | --- | --- |
| S | `code-reviewer`. Add `security-reviewer` when security-relevant paths changed (see below). | analysis, exploration, implementation, tests |
| M, L | every stage the roster lists | the checkpoints and all git work |

The security-relevant paths are listed in `securityPaths` in [.claude/workflow/config.json](../../workflow/config.json). A change to any of them always gets `security-reviewer`, and the design gate requires `security_review: true` in the plan's scope.

## Delegation message (input contract)

A subagent sees none of the conversation, so every delegation message is self-contained:

```
Task: <one sentence>
Size: S|M|L
Task brief: <pasted in full>
Design note: <pasted in full, or "none">
Write set: <exact paths or globs, or "none (read-only)">
Mode: <test-engineer only: red|green|fix>
Inputs: <file paths of artefacts too large to paste, such as the diff patch>
Done when: <the agent's output contract, from its definition>
```

Put large artefacts, such as the diff patch and check output, in files in a temp directory outside the repository (the session scratchpad when there is one), and pass their paths. Never create coordination files inside the repo; the only workflow files there are the task folder's, written by the workflow commands.

## Results (output contract)

Every agent ends its output with `STATUS: done`, `needs-decision`, `needs-approval` or `blocked`. The orchestrator acts on the status:

| Status | What the orchestrator does |
| --- | --- |
| `done` | Checks the output against the contract, then runs `task.mjs advance` |
| `needs-decision`, `needs-approval` | Asks the user, then re-delegates with the answer |
| `blocked` | Resolves the cause (widens the write set, adds the dependency, asks the user), then re-delegates. If it can't, reports to the user. |

Agents run in the background by default. Wait for each one's completion notification before using its result, and never assume what it will return.

## File ownership

| Owner | Files |
| --- | --- |
| Orchestrator | git state (branches, commits, stash, push), `CLAUDE.md`, `.claude/**`, root `package.json`, `yarn.lock`, temporary artefacts |
| `implementer` | production code, config and docs listed in its write set, plus a workspace `package.json` when a dependency is delegated by name |
| `test-engineer` | `*.spec.ts`, `*.e2e-spec.ts`, `apps/server/test/**` and `vitest.config*.ts` listed in its write set |
| Everyone else | nothing |

The plan's file plan names the owner of every file. Each agent's write set is its part of the approved `write_set` in the plan's scope block; the guard hook denies edits outside the approved write set, for subagents too.

## Parallel execution

- **Read-only agents may run in parallel** with each other, because they can't change anything. `code-reviewer` and `security-reviewer` always run together in the review stage.
- **Never run a reader alongside a writer.** A reviewer reading files while they change reports on a state that no longer exists.
- **One writer at a time** in the shared checkout. This covers:
  - `test-engineer` (red), then `implementer`, then `test-engineer` (green)
  - two `implementer` runs on different workspaces
  
  Running writers in sequence keeps test runs, `yarn build:libs` and the lockfile stable.
- Exception: two writers may run in parallel only when all of these hold:
  - their write sets are disjoint
  - they work in different workspaces
  - neither touches `libs/`, `package.json` or `yarn.lock`
  - neither runs the other's tests
- Don't use `isolation: worktree` for this. The worktree branches from the default branch, not the feature branch, so it misses the branch's earlier changes.

## Conflict prevention

1. **Before a writer:** record `git status --porcelain` as the baseline, and derive the write set from the file plan.
2. **After a writer:** run `git status --porcelain` again. Every new or modified path must be in that agent's write set and must also appear in its `Files changed` list.
3. **On a violation:** stop. Show the user the stray paths with `git diff -- <paths>`. Never reset or revert anything you didn't create without the user's approval.
4. **Review inputs:** after the last writer finishes, run the definition of done and every applicable `Check:`, then write the patch for the reviewers:
   - `git diff <base>...HEAD > <tmp>/review.patch`
   - `git diff HEAD >> <tmp>/review.patch`
   - list the untracked files from `git status --short`
5. **Merge the reviews:** combine both reviews into one fix list. Give each finding to the agent that owns its file: production files go to `implementer`, test files to `test-engineer`. Then run the review stage again, up to three rounds.
6. **Regression check:** for a regression test on code that has already changed, the orchestrator runs the `git stash` check from `test-engineering` itself, because git belongs to the orchestrator.
