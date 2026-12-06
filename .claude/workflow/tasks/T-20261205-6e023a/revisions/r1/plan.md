# Technical plan — T-20261205-6e023a: Add TypeORM with Postgres connection and migrations to server

## Approach

Add `@nestjs/typeorm`, `typeorm` and `pg` to `apps/server`. One function, `databaseOptions(url)` in `src/database/database.options.ts`, returns the Postgres `DataSourceOptions` (explicit entity list, explicit migration list, `synchronize: false`, `migrationsRun: false`). `DatabaseModule` uses it in `TypeOrmModule.forRootAsync` with `DATABASE_URL` from `ConfigService`; `src/database/data-source.ts` uses it for the TypeORM CLI, after loading `.env` when present and parsing `DATABASE_URL` with the app's `envSchema`. The CLI runs against the compiled `dist/` (`nest build && typeorm -d dist/database/data-source.js …`). `/ready` gains a `TypeOrmHealthIndicator.pingCheck('database')`. The first migration creates `users` for a minimal `User` entity.

## Options considered

- Env as one `DATABASE_URL` vs. `DB_HOST`/`DB_PORT`/… : one URL is a single required secret, matches hosted Postgres providers, and needs one schema entry. Chosen.
- CLI via `ts-node` (`typeorm-ts-node-esm`) vs. compiled `dist`: `ts-node` is a new dev dependency with known ESM friction; building first reuses `nest build`. Chosen: `dist`.
- Migrations by glob vs. explicit list (`src/database/migrations/index.ts`): a glob needs `.ts` under Vitest and `.js` in `dist`; the list is type-checked and works in both. Cost: a generated migration is added to the list by hand (documented in the README). Chosen: list.
- Run migrations at startup (`migrationsRun: true`) vs. an explicit step: startup runs race when several instances start; explicit step chosen (AC-5).
- `autoLoadEntities` vs. explicit entities: the CLI needs the list anyway, so the app uses the same list.

## Scope

```json scope
{
  "type": "feature",
  "size": "L",
  "acceptance_criteria": {
    "AC-1": "envSchema requires DATABASE_URL (postgres:// or postgresql://, no default); missing or non-Postgres URL fails, valid URL parses unchanged",
    "AC-2": "With DATABASE_URL at the Docker Postgres the app starts and GET /ready answers 200 with info.database.status 'up'",
    "AC-3": "Committed migrations on an empty database create users (id uuid pk generated, email varchar not null unique, created_at/updated_at timestamptz not null default now()) and record them in migrations; revert drops the table",
    "AC-4": "package.json scripts migration:generate/create/run/revert/show run the TypeORM CLI on one DataSource file sharing options with the app; migration:show lists the users migration as applied after migration:run",
    "AC-5": "The app uses synchronize: false and does not run migrations on startup",
    "AC-6": ".env.example, apps/server/README.md and root CLAUDE.md document DATABASE_URL and the migration commands"
  },
  "write_set": [
    "apps/server/package.json",
    "yarn.lock",
    "apps/server/.env.example",
    "apps/server/src/config/env.ts",
    "apps/server/src/config/env.spec.ts",
    "apps/server/src/app.module.ts",
    "apps/server/src/database/**",
    "apps/server/src/users/user.entity.ts",
    "apps/server/src/health/health.controller.ts",
    "apps/server/src/health/health.module.ts",
    "apps/server/vitest.config.e2e.ts",
    "apps/server/test/app.e2e-spec.ts",
    "apps/server/test/migrations.e2e-spec.ts",
    "apps/server/README.md",
    "CLAUDE.md"
  ],
  "dependencies": [
    "@nestjs/typeorm@^12.0.3 (apps/server, dependency)",
    "typeorm@^1.1.4 (apps/server, dependency)",
    "pg@^8.23.1 (apps/server, dependency)"
  ],
  "contracts": [
    "GET /ready: body now includes info.database (status up/down); 503 when the database is unreachable"
  ],
  "data_changes": [
    "Migration CreateUsers: creates table users (id uuid pk default gen_random_uuid(), email varchar(320) unique not null, created_at/updated_at timestamptz not null default now()) and TypeORM's migrations table; down drops users"
  ],
  "env_changes": [
    "DATABASE_URL (apps/server): required, postgres:// or postgresql:// URL, no default"
  ],
  "approach": "Shared databaseOptions(url) used by TypeOrmModule.forRootAsync and a CLI DataSource; CLI runs on nest build output; explicit entity and migration lists; synchronize false, no migrations on startup; TypeORM ping in /ready; first migration creates users for a minimal User entity",
  "risk_level": "medium",
  "security_review": true,
  "rollback": "Revert the PR. On any database where it ran, run migration:revert before reverting the code (drops the empty users table and leaves the migrations table, which is harmless)."
}
```

## File plan

1. `apps/server/package.json`, `yarn.lock` — `yarn workspace @project-node/server add @nestjs/typeorm typeorm pg`; scripts `typeorm` (`typeorm -d dist/database/data-source.js`), `migration:generate`, `migration:create`, `migration:run`, `migration:revert`, `migration:show` (each `nest build` first, except `create`). Owner: implementer.
2. `apps/server/src/config/env.ts` — `DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ })`, required. Owner: implementer.
3. `apps/server/.env.example` — `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/project_node` (local Docker default). Owner: implementer.
4. `apps/server/src/users/user.entity.ts` — `User` entity on table `users`, snake_case column names. Owner: implementer.
5. `apps/server/src/database/migrations/<timestamp>-CreateUsers.ts` — generated with `migration:generate`, reviewed; `apps/server/src/database/migrations/index.ts` exports `migrations`. Owner: implementer.
6. `apps/server/src/database/database.options.ts` — `databaseOptions(url)`; `apps/server/src/database/database.module.ts` — `TypeOrmModule.forRootAsync` with `ConfigService`, limited retries; `apps/server/src/database/data-source.ts` — CLI entry, default-exports one `DataSource`. Owner: implementer.
7. `apps/server/src/app.module.ts` — import `DatabaseModule`. Owner: implementer.
8. `apps/server/src/health/health.controller.ts`, `health.module.ts` — add `TypeOrmHealthIndicator.pingCheck('database')` to `/ready`. Owner: implementer.
9. `apps/server/vitest.config.e2e.ts` — `test.env.DATABASE_URL` from `process.env.DATABASE_URL` or the local Docker default. Owner: test-engineer.
10. `apps/server/src/config/env.spec.ts`, `apps/server/test/app.e2e-spec.ts`, `apps/server/test/migrations.e2e-spec.ts`. Owner: test-engineer.
11. `apps/server/README.md` (Database section), `CLAUDE.md` (Commands). Owner: implementer.

## Test plan

- AC-1 → `apps/server/src/config/env.spec.ts` (unit): missing `DATABASE_URL` fails; `mysql://…` and a non-URL fail; `postgres://…` and `postgresql://…` parse to the same string.
- AC-2 → `apps/server/test/app.e2e-spec.ts` (e2e, needs Docker Postgres): `GET /ready` is 200 with `info.database.status === 'up'`.
- AC-3 → `apps/server/test/migrations.e2e-spec.ts` (e2e): creates a throwaway database on the Docker server, runs `databaseOptions` migrations, asserts the `users` columns, types, nullability, defaults, primary key and unique constraint from `information_schema`, and the `migrations` row; reverts and asserts the table is gone; drops the database in `afterAll`. The developer database is never touched.
- AC-4 → manual, recorded in `implementation.md`: `yarn workspace @project-node/server migration:run` then `migration:show` prints `[X] … CreateUsers…`; `migration:generate` used to produce the migration.
- AC-5 → `apps/server/src/database/database.options.spec.ts` (unit): `databaseOptions(url)` has `synchronize: false`, `migrationsRun: false`, `type: 'postgres'`, the given `url`.
- AC-6 → manual: read the diff of `.env.example`, `README.md`, `CLAUDE.md`.
