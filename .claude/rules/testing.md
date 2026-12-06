---
paths:
  - "**/*.spec.ts"
  - "**/*.test.ts"
  - "**/*.e2e-spec.ts"
  - "apps/server/test/**"
  - "**/vitest.config*.ts"
---

# Testing

- Name tests so Vitest's `include` globs find them, or they never run:
  - unit tests: `*.spec.ts`, beside the code they test
  - server e2e tests: `apps/server/test/*.e2e-spec.ts`
  - a `*.test.ts` file is never picked up: rename it
- Vitest runs with `globals: true`. Use `describe`, `it`, `expect` and `vi` without importing them, and mock with `vi.fn()` and `vi.spyOn()`, never `jest.*`.
- Prefer a focused unit test of the rule you changed. Add one e2e test per new route and its main error case, not a broad suite.
- Server e2e tests build the app with `Test.createTestingModule({ imports: [AppModule] })`, pass it to `configureApp()`, call `app.init()`, and send requests through `request(app.getHttpServer())`, which needs no port. Close the app in `afterAll`.
- Assert what a client sees: the exact status code, the body, and any header the contract names. A bare "request succeeded" assertion is not enough.
- Tests never call a network host outside the process, and never sleep while waiting for time to pass: inject the clock or the delay instead.
- Set the env values a test needs in its Vitest config's `test.env`. Changing `process.env` after modules have loaded is too late.
- Never commit `.only`, `.skip` or `.todo`. Check: `git grep -nE '\.(only|skip|todo)\(' -- '*.spec.ts' '*.e2e-spec.ts'` prints nothing.
- Test at the lowest level that proves the behaviour: a unit spec for a function or schema, a testing module with stubbed collaborators for a service rule, an e2e test for a route as clients see it.
- Prove each new test can fail: run it before the change exists and see it fail for the expected reason. For a fix that is already written, `git stash push -- <source files>`, run the test, then `git stash pop`; never stash the test itself.
- Never weaken an assertion, or skip or delete a test, to get a green run. For a flaky test, run the file ten times, find the shared state, ordering or timing it depends on, and fix that; never add retries or longer timeouts.
