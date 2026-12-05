# SWE workflow

The workflow takes a task from request to pull request in ten stages, and each stage has a gate. State lives in `tasks/<task-id>/`. It is replayed from a hash-chained event log, so the history of stages, plan revisions and decisions can't be silently rewritten.

The `swe-orchestrator` skill drives the workflow, and the phase skills and subagents do the work inside each stage. This folder holds the mechanics:

| File | What |
| --- | --- |
| `bin/task.mjs` | Tasks, stages, plan revisions, validation, integrity (`yarn task …`) |
| `bin/gates.mjs` | Quality gates (`yarn gates`) |
| `bin/pr.mjs` | PR title and body, plus read-only GitHub preflight |
| `lib/` | Shared logic, Node built-ins only |
| `templates/` | The eight task artifacts |
| `config.json` | Base branch, protected branches, security-relevant paths, gate script names |
| [approval.md](approval.md) | How a plan gets approved, and why the agent can't approve it |
| [hooks.md](hooks.md) | Lifecycle hooks, failure policy, limitations |
| [quality-gates.md](quality-gates.md) | Detection, relevance, statuses, evidence |

## Stages

| # | Stage | Work (skill or agent) | Gate to leave the stage |
| --- | --- | --- | --- |
| 1 | intake | `task.mjs new` records the verbatim request and the type | request recorded |
| 2 | requirements | `task-analysis` / `task-analyst` → `brief.md` | brief complete: AC listed as `- AC-n:`, size S/M/L, no `[blocking]` question, plus type sections |
| 3 | investigation | `codebase-exploration` (+ `bug-investigation` for defects) / `architect` → `investigation.md` | file references `path:line`; root cause and reproduction for bugfix and hotfix |
| 4 | design | `technical-design` / `architect` → `plan.md` | scope block valid, write set non-empty, AC equal to the brief's, every AC in the test plan, `security_review` true when the write set touches security paths |
| 5 | risk | orchestrator → `risk.md` | risk level matches the scope, security review stated, rollback; release impact for hotfix. Leaving this stage snapshots the plan as a revision. |
| 6 | approval | **the user** | the current revision is approved, the plan files are unchanged since the snapshot, and the branch is a feature branch |
| 7 | implementation | `feature-development` / `test-engineer` (red) → `implementer` → `implementation.md` | approval valid, every change inside the write set, commits exist |
| 8 | testing | `test-engineering` / `test-engineer` (green), `gates.mjs` → `test-report.md` | latest gate run is PASS and matches the current files, the report's gate block is the generated one, every AC has coverage |
| 9 | review | `change-review` / `code-reviewer` + `security-reviewer` → `review.md` | verdicts ready, no open blocking/critical/high finding, reviewed fingerprint equals the current change |
| 10 | pr | `pr-preparation`, `pr.mjs` → `delivery.md`, `pr.md` | delivery report complete, `task.mjs verify` clean, `pr.md` generated |

`task.mjs advance` moves to the next stage only when the gate is open, and otherwise prints every blocker. `task.mjs return <stage> --reason …` goes back, for example from testing to implementation after a failure. Both are recorded.

## Task types

All four types go through every stage, including approval. They differ in what the gates require:

| Type | Extra requirements |
| --- | --- |
| feature | none beyond the defaults |
| bugfix | brief `Reproduction` (steps, expected, actual); investigation `Root cause` at `path:line` and `Reproduction evidence`; test report `Regression proof` (fails without the fix) |
| refactor | brief and test report `Behaviour preserved`; plan contracts must all be "unchanged" |
| hotfix | everything a bugfix needs, plus brief `Impact` and risk `Release impact`: a release from `develop` ships every unreleased commit too |

A hotfix is faster because its artifacts are short, not because a gate is skipped.

## Plan revisions and approval

The decision artifacts are `brief.md`, `plan.md` and `risk.md`. `task.mjs revise` (automatic on entering approval) copies them to `revisions/rN/` and records their digest and the plan's scope fingerprint.

- A revision is **material** when its scope differs from the approved revision. Scope means type, size, acceptance criteria, write set, dependencies, contracts, data, env, approach, risk level, security review and rollback. A material revision needs a new approval.
- A non-material revision, such as a wording change, keeps the earlier approval. `status` shows it as carried.
- Editing the plan files without a new revision suspends the approval: hooks and gates treat the plan as unapproved until `revise` runs.

The approval rules and the threat model are in [approval.md](approval.md).

## Artifacts

Every task has eight artifacts, created from `templates/`:

| Artifact | Stage | Evidence it must carry |
| --- | --- | --- |
| `brief.md` (task brief) | 2 | verbatim request, testable AC |
| `investigation.md` | 3 | `path:line` references; root cause for defects |
| `plan.md` (technical plan) | 4 | the `json scope` block that approval binds to |
| `risk.md` | 5 | risk level, security review decision, rollback |
| `implementation.md` | 7 | approved revision, files, commit SHAs (checked with git) |
| `test-report.md` | 8 | the generated gate block (checked against the run record), AC coverage, anything not run |
| `review.md` | 9 | the reviewed change fingerprint, verdicts, findings with status |
| `delivery.md` | 10 | outcome, AC status, head SHA, unresolved risks, follow-ups |

`task.mjs validate [id] [artifact]` lists what is missing. A section counts as filled when it has text other than guidance comments and the `_TBD_` placeholder. The stage gates run the same checks.

## Pull requests

`pr.mjs [id]` checks `gh` (installed, authenticated, `repo` scope, permission, squash merge, rulesets readable). It also checks the branch: a feature branch, pushed, containing `origin/develop`, a clean tree, and any existing PR. Then it writes `tasks/<id>/pr.md`. The body links the task ID, the approved revision and digest, the AC table, the gate table, review verdicts and open findings, remaining risks, the artifacts (blob links at the head SHA) and the commits.

It never pushes or opens anything. It prints the `git push` and `gh pr create` commands, which run only when the user asks, and Claude Code asks for confirmation (`.claude/settings.json`). Auto-merge, `--admin` and direct pushes to `develop`/`main` are denied by the guard hook and the permission deny list.

## Commands

```text
yarn task new --type feature --title "Add GET /api/version" --request "…"
yarn task status            # stage, approval, revision history, blockers
yarn task advance           # next stage when the gate is open
yarn task revise --note "…" # new plan revision
yarn task validate          # artifact completeness
yarn task verify            # event chain, snapshots, approval evidence
yarn gates                  # quality gates for the current change (records into the active task)
node .claude/workflow/bin/gates.mjs --report <id>   # block for test-report.md
node .claude/workflow/bin/pr.mjs [<id>] [--preview]
yarn workflow:test          # the workflow's own tests (node:test)
```

Commit a task's folder with the change. `.active`, gate logs and `.runs/` are local and gitignored.
