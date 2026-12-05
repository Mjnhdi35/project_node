---
name: test-engineering
description: Write, fix or strengthen tests in this repo with Vitest - choose the test level, write tests that assert what clients see, and prove each new test fails without the change it covers. Use when adding tests, fixing failing or flaky tests, or covering an acceptance criterion.
when_to_use: 'The user asks to write tests, add coverage, or fix a failing or flaky test, or a step in feature-development or bug-investigation needs a test.'
argument-hint: "[file, behaviour or failing test]"
---

# Test engineering

## Preconditions

- The behaviour under test is defined by an acceptance criterion, a design test plan, or a bug reproduction.
- **Read** `.claude/rules/testing.md`. For `apps/server`, also load the `nestjs-testing` skill.
- `apps/web` has no test runner yet (`web.md`). For a web change, report how you verified it instead of adding one.

## Procedure

1. Pick the lowest level that proves the behaviour:
   - a pure function or schema: a unit spec with no framework
   - a service rule: a testing module with stubbed collaborators
   - a route as clients see it: an e2e test through `configureApp()`
2. Write the test beside the code (`*.spec.ts`), or in `apps/server/test/*.e2e-spec.ts`. Name it after the behaviour, not the method.
3. Assert the observable result: the exact status, the body, the headers, the returned value, the thrown error. Cover the main path and the error case the criterion names.
4. Prove the test can fail:
   - New behaviour: run the test before the implementation exists and see it fail for the expected reason.
   - Regression test, fix not yet committed: `git stash push -- <source files>`, run the test, see it fail, then `git stash pop`.
   - Regression test, fix already committed: `git checkout <base> -- <source files>`, run the test, see it fail, then `git checkout HEAD -- <source files>`. Never stash or revert the test file itself.
5. Run the file on its own (`yarn workspace @project-node/<name> test <file>`), then the workspace's full `test` (and `test:e2e`).
6. For a flaky test, run the file 10 times: `for i in $(seq 10); do yarn workspace @project-node/<name> test <file> || break; done`. Find the shared state, the ordering or the timing it depends on, and fix that cause. Never add retries or longer timeouts instead.

## Constraints

- Never weaken an assertion, skip a test or delete one to get a green run. Never commit `.only`, `.skip` or `.todo` (`testing.md`).
- No network, no real sleeps, no ports: `request(app.getHttpServer())`.
- Keep the scope focused: one test per criterion or bug, plus its main error case. Don't build a broad e2e suite.

## Output

- Tests added or changed, as `path` and test name, each mapped to its criterion or bug.
- Proof of failure without the change: the command and the failure line.
- The full suite results for each workspace.
