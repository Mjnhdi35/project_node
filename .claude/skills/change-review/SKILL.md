---
name: change-review
description: Review the current branch's changes against this repo's engineering rules - run every rule check for the touched paths, read the diff for correctness, contract, security, test and documentation problems, and report ranked findings. Use before preparing a PR or after finishing an implementation.
when_to_use: 'The user asks to review their changes or whether a branch is ready, at the end of feature-development or bug-investigation, or before pr-preparation. For a deep multi-agent review the user can run the built-in /code-review instead.'
argument-hint: "[base ref, default origin/develop]"
---

# Change review

The repo's own checklist. It doesn't replace Claude Code's built-in `/code-review`: suggest that one for large or risky diffs, and let the user run it.

## Preconditions

- There are changes: `git diff origin/develop...HEAD`, or uncommitted work in `git status --short`.
- `git fetch origin` has run, so the base is current.

## Procedure

1. Collect the changes against the base ref: the argument if one was given (`$ARGUMENTS`), otherwise `origin/develop`. Use all three sources:
   - `git diff <base>...HEAD`: committed changes
   - `git diff HEAD`: uncommitted changes
   - `git status --short`: untracked files (`??`), which neither diff shows; read those files in full
2. **Read** the rule file for each changed path (see the rule mapping table in `codebase-exploration`). The universal rules are already loaded.
3. Run every `Check:` command in those rule files. Record each one as pass or fail, with its output.
4. Run the definition of done from `CLAUDE.md` for each touched workspace.
5. Read the diff hunk by hunk, asking these questions:
   - **Correctness**: does each acceptance criterion hold? Are edge cases (empty, null, missing, duplicate, concurrent) handled?
   - **Contract**: are status codes, error bodies, schemas and exported types unchanged, or deliberately changed with their consumers updated?
   - **Security**: is input validated at the boundary? Are secrets kept out of logs and responses? Can entity fields leak (`security.md`)?
   - **Tests**: does each behaviour change have a test that fails without it (`testing.md`)?
   - **Scope and docs**: are there unrelated changes? Are the docs and `.env.example` updated (`maintainability.md`)?
   - Anything a rule without a `Check:` says, verified by reading.
6. Rank each finding:
   - **blocking**: wrong behaviour, a security issue, a failing check, a missing test
   - **should-fix**: a rule violation that doesn't break behaviour
   - **nit**
7. Fix findings only if the user asked, or if this skill was run from `feature-development`, `bug-investigation` or `swe-orchestrator`. Re-run the checks after fixing.

## Constraints

- Report only what you can point at: `path:line` and the rule or behaviour it breaks. Skip style that Prettier and ESLint already decide.
- Never approve with a failing check.

## Output

A **Review**:

- Checks table: command and pass/fail
- Findings, ranked: `path:line`, the problem, the rule, and the fix
- Verdict: ready, or blocked by N findings
