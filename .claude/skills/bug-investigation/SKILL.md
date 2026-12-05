---
name: bug-investigation
description: Find the root cause of a bug in this repo by reproducing it with a failing test, testing hypotheses against evidence and locating the faulty line, then fix it minimally with a regression test. Use for errors, wrong results, crashes, failing tests or flaky behaviour.
when_to_use: 'The user reports something broken ("returns 500", "test fails", "does not start", "wrong value"), pastes an error or stack trace, or asks why something happens. swe-orchestrator runs it in the investigation stage of a bugfix or hotfix; when the user wants the fix shipped as a PR, start from swe-orchestrator instead.'
argument-hint: "[symptom or error]"
---

# Bug investigation

## Preconditions

- A symptom: an error message, an observed versus expected result, or a failing command.
- For a production issue in `apps/server`, check whether NestJS Observe data is available (`apps/server/AGENTS.md`). If it is, start from that trace, not from the code alone.

## Procedure

1. Record the symptom exactly: the command, the input, the expected result and the actual result, plus the error text and stack trace.
2. Reproduce it with the smallest command possible. Then turn that into a failing test at the lowest level that shows the bug, following `testing.md` (use `test-engineering`). If you can't reproduce it, say so and list what you tried. Don't fix anything blind.
3. Map the code path from the entry point to the failure (`codebase-exploration`).
4. List hypotheses. For each, write down the evidence that would confirm or refute it, then check that evidence: read the code, add a temporary log, or narrow the test input. Strike each refuted hypothesis with its evidence.
5. Name the root cause as a `path:line` and a one-sentence mechanism. A symptom ("x is undefined") is not a root cause; why x is undefined is.
6. Search for the same faulty pattern elsewhere: `git grep` within the workspace. Report other occurrences, and fix them only if they are in scope.
7. Fix the root cause with the smallest change that makes the failing test pass. Before editing, **Read** the rule files for the paths you'll touch (see the rule mapping table in `codebase-exploration`). Afterwards, run `yarn build:libs` if a lib changed, then meet the definition of done in `CLAUDE.md`.
8. Remove every temporary log or probe you added.

## Constraints

- No fix before a reproduction, and no fix that only hides the symptom (catching and ignoring, retrying, widening a type).
- One bug per change. A second bug you find goes into the report as its own item.
- Never weaken a test to make it pass.

## Output

A **Bug report** in the reply:

- Symptom
- Reproduction (the command or test)
- Hypotheses tried, with evidence
- Root cause (`path:line` and the mechanism)
- Fix (files changed)
- Regression test (name, and proof it failed before the fix)
- Same pattern elsewhere
- Checks run
