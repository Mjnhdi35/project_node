# Investigation report — T-20261205-f0aad9: Add GET /api/version endpoint

## Files

- `apps/server/src/app.module.ts:7` — `imports` list where `VersionModule` is registered.
- `apps/server/src/health/health.module.ts:1` and `apps/server/src/health/health.controller.ts:1` — the module/controller pattern to copy.
- `apps/server/src/app.setup.ts:1` — global prefix `api` with `exclude: ['health', 'ready']`; `version` is not excluded.
- `apps/server/package.json:3` — `"version": "0.0.1"`, the value to return.

## Tests covering

- `apps/server/test/app.e2e-spec.ts:1` covers `/api`, `/health`, `/ready`, 404s and `/docs-json`. Nothing covers `/api/version` yet; AC-1, AC-2 and AC-4 need new tests. AC-3 needs a manual check against the build.

## Rules that apply

- `.claude/rules/server.md`: feature folder, `/api` prefix, Nest exceptions, Zod only through `@project-node/zod`.
- `.claude/rules/nodejs.md`: `import.meta.url` paths, `node:` imports, no `*Sync` per request, no `process.env` outside config.
- `.claude/rules/architecture.md`: return a mapped response type, never the parsed `package.json`.
- `.claude/rules/testing.md`: one e2e test per route, exact body assertions.

## Findings

- `apps/server/tsconfig.build.json` sets `rootDir: ./src`, so a JSON import of `../../package.json` passes `typecheck` (root `tsconfig.json` has `rootDir: "."`) but fails `nest build` with TS6059. Evidence: `apps/server/tsconfig.build.json:1`, `libs/tsconfig/base.json:10` (`resolveJsonModule: true`).
- `src/version/*.ts` compiles to `dist/version/*.js`. Both sit two levels below `apps/server/`, so `new URL('../../package.json', import.meta.url)` resolves to the same file from source and from the build.
- `npm_package_version` is not set under `node dist/main`, and reading `process.env` outside `config/env.ts` breaks `nodejs.md`.
- Unknown: how `nest deploy` packages the app, and whether `package.json` ships next to `dist/`.
