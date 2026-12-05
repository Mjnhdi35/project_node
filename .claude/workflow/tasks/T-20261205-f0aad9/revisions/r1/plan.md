# Technical plan — T-20261205-f0aad9: Add GET /api/version endpoint

## Approach

Read `apps/server/package.json` once at startup with an async factory provider: `readFile` plus a Zod schema that also checks `name === '@project-node/server'`. Expose the result through `VersionService` and a `GET /api/version` controller that returns `{ version }`. A failed read rejects bootstrap, so the server refuses to start (AC-4).

## Options considered

1. JSON import of `package.json`: no I/O code, but `nest build` fails with TS6059 under `rootDir: ./src`, and fixing that moves `dist/main`. Rejected.
2. `process.env.npm_package_version`: breaks `nodejs.md`, and is empty under `node dist/main` (AC-3). Rejected.
3. Async read once at startup, validated by name. It works from `src` and `dist` and never blocks the event loop. **Chosen.**

## Scope

```json scope
{
  "type": "feature",
  "size": "M",
  "acceptance_criteria": {
    "AC-1": "GET /api/version answers 200 with exactly { version } equal to apps/server/package.json",
    "AC-2": "GET /version answers 404; the route stays under the api prefix",
    "AC-3": "the built app (node dist/main) returns the same version",
    "AC-4": "a missing or invalid package.json stops the server at startup with an error naming the file"
  },
  "write_set": [
    "apps/server/src/version/**",
    "apps/server/src/app.module.ts",
    "apps/server/test/version.e2e-spec.ts"
  ],
  "dependencies": [],
  "contracts": ["GET /api/version -> 200 { version: string }"],
  "data_changes": [],
  "env_changes": [],
  "approach": "async factory provider reads and validates apps/server/package.json once at startup",
  "risk_level": "low",
  "security_review": false,
  "rollback": "revert the squash commit; the route is new and nothing depends on it"
}
```

## File plan

1. `apps/server/src/version/version.schemas.ts`: `serverPackageSchema`, `VersionResponse` (implementer)
2. `apps/server/src/version/version.service.ts`: `readServerVersion`, `parseServerVersion`, `VersionService` (implementer)
3. `apps/server/src/version/version.controller.ts`: `GET /version` (implementer)
4. `apps/server/src/version/version.module.ts`: async factory provider (implementer)
5. `apps/server/src/app.module.ts`: import `VersionModule` (implementer)
6. `apps/server/src/version/version.service.spec.ts`: unit tests (test-engineer)
7. `apps/server/test/version.e2e-spec.ts`: e2e tests (test-engineer)

## Test plan

- AC-1: e2e `test/version.e2e-spec.ts`, `GET /api/version` → 200 and `toEqual({ version })` read from `package.json`.
- AC-2: e2e, same file, `GET /version` → 404.
- AC-3: manual: `yarn workspace @project-node/server build`, `start:prod`, then `curl.exe http://localhost:3000/api/version`.
- AC-4: unit `version.service.spec.ts`: `parseServerVersion` rejects a wrong name, a missing or empty version, and a non-object; `readServerVersion` rejects a missing file.
