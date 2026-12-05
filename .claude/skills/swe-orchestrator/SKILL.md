---
name: swe-orchestrator
description: Entry point for building or fixing something in this repo end to end. It runs the ten-stage workflow (intake, requirements, investigation, design, risk, approval, implementation, testing, review, PR) for features, bugfixes, refactors and hotfixes, records each stage in a task, and stops for the user's plan approval before any code changes.
when_to_use: 'The user asks to build, implement, add or change a feature, to fix a bug and ship the fix, to refactor, to hotfix, or to take work from idea to PR: any request spanning analysis, code and verification. Not for a question, a one-line edit, a review-only or test-only request, or diagnosis without a fix.'
argument-hint: "[task]"
---

# SWE orchestrator

This skill coordinates the workflow in [.claude/workflow/README.md](../../workflow/README.md); the work happens in the phase skills. Run each stage in one of two ways:

- **Inline**: invoke the phase skill with the Skill tool.
- **Delegated**: hand the stage to the subagent in the `Agent` column below, following [agents.md](agents.md). That file covers the delegation message, file ownership, the parallel rules and conflict checks.

You stay responsible for the workflow: the user conversation, every checkpoint, all git work, the task records, and checking each subagent's result against its contract. Name the current stage in one line as you enter it.

## Routing

If the request is not end-to-end work, hand it to a single skill instead and stop:

| Request | Skill |
| --- | --- |
| Scope or acceptance criteria only | `task-analysis` |
| "Where is / how does X work" | `codebase-exploration` |
| "How should we build X" | `technical-design` |
| "Why does X fail", with no fix asked for | `bug-investigation` |
| Tests only | `test-engineering` |
| Review only | `change-review` |
| Commit, push or PR for finished work | `pr-preparation` |
| Release | `git-workflow` |

## Preconditions

- An engineering request (`$ARGUMENTS` or the latest message).
- `git status --short` holds nothing unrelated to this task. If it does, report it and ask before you continue.

## Procedure

Commands are `node .claude/workflow/bin/task.mjs …` (`yarn task …`). After each stage's artifact is filled, run `task.mjs advance`. If it prints blockers, fix them; never work around a gate.

| # | Stage | Skill | Agent (M, L) | Artifact |
| --- | --- | --- | --- | --- |
| 1 | intake | none: `task.mjs new --type feature\|bugfix\|refactor\|hotfix --title … --request-file <verbatim request>` | none | event log |
| 2 | requirements | `task-analysis` | `task-analyst` | `brief.md` |
| 3 | investigation | `codebase-exploration`, plus `bug-investigation` (reproduce, root cause) for bugfix and hotfix | `architect` | `investigation.md` |
| 4 | design | `technical-design` (one-line options for S) | `architect` (same run as stage 3) | `plan.md` with the `json scope` block |
| 5 | risk | none: you write it | none | `risk.md` |
| 6 | approval | none: **stop** | none | revision rN (made by `advance`) |
| 7 | implementation | `git-workflow` (feature branch), `feature-development` | `test-engineer` (red), then `implementer` | code, `implementation.md` |
| 8 | testing | `test-engineering` | `test-engineer` (green) | `yarn gates`, then `test-report.md` |
| 9 | review | `change-review` | `code-reviewer` and `security-reviewer`, in parallel | `review.md` |
| 10 | pr | `pr-preparation` | none | `delivery.md`, `pr.md` |

- S tasks run stages 2 to 8 inline and delegate only the review. When to add `security-reviewer`: see [agents.md](agents.md).
- Stage 6: show the user the plan (`task.mjs status` prints the revision, its material changes and the exact `APPROVE …` line), then end your turn. Only the user's `APPROVE` line, or their own terminal command, approves. A "yes" or "go ahead" is not an approval, and you never run `task.mjs approve` or `reject`. On `REJECT`, revise the plan and ask again.
- Create the feature branch before advancing past approval. The gate requires it.
- When something needs to change after approval (a file outside the write set, a new criterion, contract, dependency or risk), update the plan, run `task.mjs revise`, and stop for approval if it is material. Hooks block edits until then.
- Stage 8: `yarn gates` records the run in the task. Paste `gates.mjs --report <id>` into `test-report.md`; never write gate results by hand. A FAIL or NOT_RUN returns to stage 7 (`task.mjs return implementation --reason …`).
- Stage 9: write the patch, run the reviewers, merge their findings, route fixes to the file owners, then run the gates and the review again. The loop is limited to three rounds; if the work is still not ready, stop and report what is left. Record the `fingerprint:` from the final gate run in `review.md`.
- Stage 10: `node .claude/workflow/bin/pr.mjs` writes the PR body and prints the push and `gh pr create` commands. Run them only when the user asks.

## Checkpoints: stop and wait for the user

- Stage 2 leaves a `[blocking]` question.
- Stage 6, always. Every task needs the user's approval of the current plan revision, hotfixes included.
- A material plan revision after approval.
- Any action that needs explicit permission: push, opening or merging a PR, a release, or a dependency the plan didn't list.
- The task grows mid-way, with a new workspace or a new contract. Return to stage 2 and re-size it.

## Constraints

- Never edit source before the approval gate is open, and never report done while a gate blocks or a check fails.
- Never edit `events.jsonl`, `revisions/` or `gates/` by hand. Only the commands write them.
- Work that is independent and outside the task becomes a follow-up, not part of this change.

## Output

A **Final report**: the content of `delivery.md`. That is the outcome; each AC with its status and evidence; the head SHA and gate run; the review verdicts; the unresolved risks; and the follow-ups. Add the commands you ran and the PR URL, if any.
