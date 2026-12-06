# Investigation report — T-20261205-6e023a: Add TypeORM with Postgres connection and migrations to server

## Files

- `apps/server/src/config/env.ts:3` — `envSchema`; add the required `DATABASE_URL`.
- `apps/server/.env.example:1` — document `DATABASE_URL` with the local Docker default.
- `apps/server/src/app.module.ts:11` — `imports`; register the new `DatabaseModule` after `ConfigModule`.
- `apps/server/src/health/health.controller.ts:22` — `ready()` checks nothing yet (`this.health.check([])`); add a TypeORM ping.
- `apps/server/src/health/health.module.ts:6` — `TerminusModule` import; `TypeOrmHealthIndicator` comes from it.
- `apps/server/package.json:9` — scripts and dependencies.
- `apps/server/vitest.config.e2e.ts:8` — `test` block; add `test.env.DATABASE_URL`.
- `apps/server/test/app.e2e-spec.ts:44` — `/ready` test; tighten to assert the database check.
- `apps/server/README.md:23` — "Project setup" section; add a Database section.
- `CLAUDE.md:22` — Commands list; add the migration step.
- New: `apps/server/src/database/` (options, module, CLI data source, migrations), `apps/server/src/users/user.entity.ts`, `apps/server/src/config/env.spec.ts`, `apps/server/test/migrations.e2e-spec.ts`.

## Tests covering

- `apps/server/test/app.e2e-spec.ts:44` — `/ready` answers 200 with `status: 'ok'`; does not cover any dependency check.
- `apps/server/src/app.controller.spec.ts:1`, `apps/server/src/common/http-error.filter.spec.ts:1` — unit tests that do not build `AppModule`, so they are unaffected.
- Gaps: no spec for `envSchema` (`apps/server/src/config/env.ts:3`), no database tests at all.

## Rules that apply

- `.claude/rules/server.md`, `typescript.md`, `testing.md`, `security.md`, `dependencies.md`, `architecture.md`, `maintainability.md`, `git.md`.
- Skill `nestjs-data` (`apps/server/.claude/skills/nestjs-data/SKILL.md:24`): `synchronize: false`, migrations through TypeORM's CLI with a `DataSource` file sharing the app's options; times in `timestamptz`.
- `apps/server/AGENTS.md:11` — use the first-party `@nestjs/typeorm`.

## Findings

- Docker Postgres is running: `docker ps` → `project-node-postgres-1 Up 6 hours (healthy) 127.0.0.1:5432->5432/tcp`; defaults in `infra/compose.yaml:11` and `infra/.env.example:2` give `postgres:postgres@127.0.0.1:5432/project_node`.
- Versions on the registry: `@nestjs/typeorm` 12.0.3 (peers `typeorm ^0.3.0 || ^1.0.0-dev`, Nest `^12`), `typeorm` 1.1.4 (peer `pg ^8.5.1`), `pg` 8.23.1. `pg` is pure JS (`pg-native` is an optional peer), so no install script or native binary is needed.
- The preset `libs/tsconfig/nestjs.json:9` already enables `experimentalDecorators`, `emitDecoratorMetadata` and turns off `strictPropertyInitialization`, which TypeORM entities need.
- The app is ESM (`apps/server/package.json:8` `"type": "module"`) with `.js` import suffixes; Node is v26.13.1. Node's type stripping cannot run decorator-based TS, so the TypeORM CLI runs against the compiled `dist/` (`nest build` first) rather than `ts-node`, which would be a new dependency.
- `ConfigModule.forRoot({ validationSchema: envSchema })` at `apps/server/src/app.module.ts:12` validates env at boot; the CLI data source runs outside Nest, so it must load `.env` and parse the same schema itself.
- Loading migrations by glob would need `.ts` under Vitest and `.js` in `dist`; an explicit, typed list of migration classes works in both.
- No `.github/workflows` file runs tests (only `release.yml`), so the new Postgres prerequisite for e2e affects local runs only.
- Unknown until implementation: the exact file the TypeORM 1.1 CLI generates (`migration:generate` naming and ESM output); it gets formatted and linted like any source file.
