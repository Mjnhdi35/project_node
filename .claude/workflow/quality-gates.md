# Quality gates

The gates run with one command:

```text
yarn gates [--task <id>] [--all] [--base <ref>] [--skip <kind|id> …] [--dry-run] [--json] [--verbose]
```

Exit code: `0` PASS, `1` FAIL, `2` INCOMPLETE (something applicable didn't run), `3` usage or internal error. `yarn gates detect` shows what was detected without running anything.

## Detection

Nothing is hardcoded to a framework. The gates read:

- **Package manager:** the `packageManager` field, else the lockfile (`yarn.lock` with `.yarnrc.yml` means Yarn 2+, then `pnpm-lock.yaml`, `bun.lock(b)`, `package-lock.json`), else npm.
- **Workspaces:** `workspaces` in `package.json` (array or `{ packages }`), or `pnpm-workspace.yaml`.
- **Standalone projects:** other `package.json` folders up to three levels deep. Each keeps the package manager of its own lockfile, so mixed repositories work.
- **Checks:** script names per check kind come from `config.json` → `gates.scripts`. The defaults are lint `lint`; typecheck `typecheck`/`type-check`/`tsc`; unit `test:unit`/`test`; integration `test:e2e`/`test:integration`/`test:int`; build `build`.
- **Format:** Prettier, when it is a root dependency. Prettier's own API decides which changed files it ignores, so the result never claims files it skipped.
- **Security:** a built-in secret scan of the changed files, plus the package manager's audit (`yarn npm audit`, `yarn audit`, `npm audit`, `pnpm audit`).

## Relevance

Changed files are those that differ from `merge-base(<base>, HEAD)`, including uncommitted and untracked files.

- A file maps to the deepest project that contains it. Dependents of a changed package are affected too, transitively.
- Root manifests and lockfiles (`gates.globalFiles`) and shared root config (`gates.rootConfig`) affect every project.
- `gates.ignoreForRelevance` covers `.claude/**`, Markdown and `docs/**`. These files never trigger package checks, but they are still format-checked and secret-scanned.
- A package that an affected package depends on is built first. Its consumers' checks need that build to pass.
- The audit runs only when a manifest or lockfile changed, or with `--all`.

## Statuses

| Status | Meaning |
| --- | --- |
| PASS | the command ran and exited 0 (the audit also passes when every advisory is in the human-accepted `audit-baseline.json`) |
| FAIL | it ran and exited non-zero, or the secret scan found something |
| NOT_RUN | it applies but didn't run: `--skip`, `--dry-run`, a prerequisite that didn't pass, a missing tool or script, or a timeout. The reason says which. |
| NOT_APPLICABLE | the package has no such script, or the change doesn't touch the package |

The verdict is FAIL if anything failed, INCOMPLETE if anything applicable didn't run, and PASS otherwise. A NOT_RUN is never reported as passing.

## Evidence

Each run is a JSON record. With a task, it goes to `tasks/<id>/gates/<run>.json` and its SHA-256 is appended to the task's event log. Without one, it goes to `.claude/workflow/.runs/`. The record holds:

- git head, branch, base, merge base, and whether the tree was dirty
- the detected projects
- the changed, relevant and affected files, and a content fingerprint of the change
- for every check: command, working directory, exit code, start and finish timestamps, duration, status and reason
- the last 25 lines of output, the SHA-256 of the full output, and the log path (logs are local and gitignored)

`gates.mjs --report <id>` prints the block for `test-report.md`. The testing gate regenerates the block from the recorded run and compares the two, so an edited block fails. Any later change to the files changes the fingerprint and makes the run stale.

## Audit baseline

This repository has pre-existing high advisories (through `@nestjs/mau`). The audit fails until a human accepts them: `node .claude/workflow/bin/gates.mjs audit-baseline`, run in their own terminal, lists the advisories and asks for a reason. The agent can't run it. A new advisory not in the baseline fails the audit.
