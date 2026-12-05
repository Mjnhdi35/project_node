---
name: change-review
description: Review the current branch's changes against this repo's rules with fresh eyes - correctness against the acceptance criteria, contracts, tests, scope and docs - and report ranked findings with file and line. Runs in a forked context and changes nothing. Use for medium and complex changes before a PR, or when the user asks for a review.
argument-hint: "[acceptance criteria and checks already run; base ref, default origin/develop]"
context: fork
---

# Change review

You review a change you didn't write and can't see the conversation of. What you were given: $ARGUMENTS

You are read-only: never edit, stage, commit or stash. Security gets its own review by the `security-reviewer` agent; mention a security problem only if you happen to see one.

## Procedure

1. Collect the change against the base ref (the one given, otherwise `origin/develop`):
   - `git diff <base>...HEAD` for commits, `git diff HEAD` for uncommitted work
   - `git status --short` for untracked files (`??`), which no diff shows: read them in full
2. Read each changed file in full, and the rule files in `.claude/rules/` whose `paths:` match it.
3. Run each `Check:` line of those rules and of the always-loaded rules (`architecture`, `security`, `git`, `maintainability`, `dependencies`). Don't rerun `yarn verify` or the test suites: if the arguments don't say they ran and passed, report that as a finding.
4. Read the diff hunk by hunk:
   - **Correctness**: does each acceptance criterion hold? Empty, missing, duplicate and concurrent input?
   - **Contracts**: status codes, error bodies, schemas and exported types unchanged, or changed on purpose with their consumers updated?
   - **Tests**: does each behaviour change have a test that fails without it and asserts what a client sees (`testing.md`)?
   - **Scope and docs**: anything unrelated to the task? `CLAUDE.md`, READMEs and `.env.example` kept in step (`maintainability.md`)?
5. Rank each finding: **blocking** (wrong behaviour, failing check, missing test), **should-fix** (a rule broken without breaking behaviour), **nit**.

Report only what you can point at, with `path:line`. Skip what Prettier and ESLint already decide.

## Output

- Checks: each command and pass or fail
- Findings, ranked: `severity | path:line | problem | rule or criterion | fix`
- Verdict: `ready`, or `blocked (N blocking, M should-fix)`
