# Implementation report — T-20261205-6e023a: Add TypeORM with Postgres connection and migrations to server

## Summary

`apps/server` connects to Postgres through `@nestjs/typeorm` with a required `DATABASE_URL`, reports the database in `/ready`, and manages its schema through committed migrations (first one: `users`). The `migration:*` scripts run the TypeORM CLI on the build with a data source that shares `databaseOptions()` with the app.

## Plan revision

r1 (digest ca01eb95fb37, approved by the user 2026-12-05T09:37:29Z).

## Files changed

- `apps/server/package.json:24` — `typeorm` and `migration:*` scripts; dependencies `@nestjs/typeorm`, `pg`, `typeorm`.
- `yarn.lock` — lock entries for the three packages.
- `apps/server/src/config/env.ts:14` — required `DATABASE_URL`; `readDatabaseUrl()` at `:23` for the CLI.
- `apps/server/src/config/env.spec.ts:3` — AC-1 unit tests.
- `apps/server/src/database/database.options.ts:6` — shared options (`synchronize: false`, `migrationsRun: false`, `uuidExtension: 'pgcrypto'`, `installExtensions: false`).
- `apps/server/src/database/database.options.spec.ts:5` — AC-5 unit tests.
- `apps/server/src/database/database.module.ts:9` — `TypeOrmModule.forRootAsync` with `ConfigService`.
- `apps/server/src/database/data-source.ts:6` — CLI data source.
- `apps/server/src/database/migrations/1796463555933-CreateUsers.ts:6` — generated migration.
- `apps/server/src/database/migrations/index.ts:9` — migration list.
- `apps/server/src/users/user.entity.ts:9` — `User` entity.
- `apps/server/src/app.module.ts:13` — `DatabaseModule` registered.
- `apps/server/src/health/health.controller.ts:29` — `pingCheck('database')` in `/ready`.
- `apps/server/vitest.config.e2e.ts:9` — `test.env.DATABASE_URL`.
- `apps/server/test/app.e2e-spec.ts:44` — `/ready` asserts `info.database.status`.
- `apps/server/test/migrations.e2e-spec.ts:9` — AC-3 on a throwaway database.
- `apps/server/.env.example:11`, `apps/server/README.md:23`, `CLAUDE.md:23` — docs.

## Commits

- Base: `45a69eb` (origin/develop).
- `78f6702` feat(server): add typeorm with postgres connection and migrations

## Deviations from plan

- `apps/server/src/health/health.module.ts` needed no change: `TerminusModule` already provides `TypeOrmHealthIndicator`.
- The first generated migration used `uuid_generate_v4()` (needs the `uuid-ossp` extension); options now set `uuidExtension: 'pgcrypto'` with `installExtensions: false` so it uses the built-in `gen_random_uuid()`, as the plan's data change states. Inside the approved write set and scope.
- Yarn's TypeScript plugin added `@types/pg` automatically; it was removed, since it was not an approved dependency and nothing imports `pg` directly.

Manual evidence for AC-4 (Docker Postgres, `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/project_node`):

```
$ yarn migration:generate src/database/migrations/CreateUsers
Migration …/src/database/migrations/1796463555933-CreateUsers.ts has been generated successfully.
$ yarn migration:run
Migration CreateUsers1796463555933 has been executed successfully.
$ yarn migration:show
[X] 1 CreateUsers1796463555933
$ yarn migration:create <scratch>/Probe
Migration <scratch>/1796463694303-Probe.ts has been generated successfully.   (file removed)
```

Audit (`yarn npm audit --all --recursive --severity high`): no advisory lists `typeorm`, `@nestjs/typeorm` or `pg` or their dependencies as dependents. Pre-existing advisories: `undici` via `@nestjs/mau`, one via `external-editor`, several via `node-gyp`.
