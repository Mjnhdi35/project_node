# Task brief — T-20261205-6e023a: Add TypeORM with Postgres connection and migrations to server

Type: feature

## Request

Vào trong apps/server thâm typeorm, connect với pg đang chạy ở docker, làm luôn cả migration

Follow-up answer from the user (first migration): "Bảng users mẫu" — add a minimal `User` entity and a migration that creates its table, with no endpoint.

## Goal

`apps/server` talks to the Postgres from `infra/compose.yaml` through TypeORM, and the schema is managed by committed migrations that developers generate, run and revert with yarn scripts.

## Acceptance criteria

- AC-1: The server's env schema requires `DATABASE_URL` (a `postgres://` or `postgresql://` URL, no default): parsing without it, or with a non-Postgres URL, fails; a valid URL parses unchanged.
- AC-2: With `DATABASE_URL` pointing at the Docker Postgres, the app starts and `GET /ready` answers 200 with `info.database.status` equal to `"up"`.
- AC-3: Running the committed migrations on an empty database creates a `users` table with columns `id` (uuid, primary key, generated), `email` (varchar, not null, unique), `created_at` and `updated_at` (timestamptz, not null, default now()), and records them in the `migrations` table; reverting the migration drops the table.
- AC-4: `apps/server/package.json` has scripts `migration:generate`, `migration:create`, `migration:run`, `migration:revert` and `migration:show` that run the TypeORM CLI against one DataSource file sharing its options with the app; `migration:show` against the Docker database lists the users migration as applied after `migration:run`.
- AC-5: The app never synchronizes the schema (`synchronize: false`) and does not run migrations on startup; migrations are an explicit step.
- AC-6: `apps/server/.env.example`, `apps/server/README.md` and the root `CLAUDE.md` document `DATABASE_URL` and the migration commands.

## Scope

In scope (workspace `apps/server` only, plus root `CLAUDE.md` and `yarn.lock`):
- Dependencies `@nestjs/typeorm`, `typeorm`, `pg`.
- `DATABASE_URL` in the env schema and `.env.example`.
- A database module (TypeORM root config), a CLI DataSource file, shared options, the `User` entity, the first migration.
- Database ping in `/ready`.
- Migration scripts, unit and e2e tests, docs.

Out of scope (report, don't change):
- Any users endpoint, service or repository.
- `infra/compose.yaml` (already exposes Postgres on `127.0.0.1:5432`).
- A CI pipeline that runs e2e tests against Postgres (no test CI exists yet).
- Replacing the stock Nest text in `apps/server/README.md`.

## Size

L — new runtime dependencies, a new env contract, and a data migration.

## Open questions

none. Note for approval: the server e2e tests now need the local Docker Postgres running (`yarn infra:up`), since `AppModule` connects at startup. This is a localhost service, not an outside network host, but it is a new prerequisite for `test:e2e`.
