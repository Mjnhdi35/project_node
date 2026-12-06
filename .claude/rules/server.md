---
paths:
  - "apps/server/**"
---

# apps/server

NestJS 12 is newer than most training data. Load the matching `nestjs-*` skill before changing Nest code; it covers status codes, route order, provider scope and module wiring. This file only adds what is specific to this repo.

- Put each feature in its own folder, `src/<feature>/`: `<feature>.module.ts`, `.controller.ts`, `.service.ts`, `<feature>.schemas.ts`, with specs beside them. Register the module in `AppModule`'s `imports`.
- Anything that changes how a request is handled goes in `configureApp()` in `src/app.setup.ts`: pipes, filters, middleware, the global prefix, CORS, OpenAPI. The e2e tests call `configureApp()` and never run `main.ts`. `main.ts` keeps only process and listener settings: the logger, socket timeouts and `listen()`.
- Serve routes under `/api`. Only `/health` and `/ready` stay at the root, through the `exclude` list in `setGlobalPrefix`. A new root-level route has to be added to that list.
- Build validation schemas with `@project-node/zod`, never by importing `zod`. Check: `git grep -n "from 'zod'" -- apps/server/src apps/server/test` prints nothing.
- Report errors by throwing Nest exceptions. `HttpErrorFilter` turns every error into `{ statusCode, error, message, path, requestId, timestamp }`; never build an error body by hand.
- Import a class injected through a constructor as a value. `import type` erases its metadata, and the app fails at startup with `Nest can't resolve dependencies`.
- The server listens on `PORT` and allows the origins in `CORS_ORIGINS` (`http://localhost:3001`, the web app, in `.env.example`).
- The env schema in `src/config/env.ts` gives no variable a default: every one is set in `.env` (copied from `.env.example`) or the shell, and in `vitest.config.e2e.ts` for the e2e tests. A new variable goes into all three.

## Database migrations

- Create every migration with the TypeORM CLI: `yarn migration:create src/database/migrations/<PascalCaseName>`, run in `apps/server`. Never write the file, its class name or its timestamp by hand. Then add the class to the list in `src/database/migrations/index.ts`.
- Write `up()` and `down()` with the `QueryRunner` schema API (`createTable` with `Table`, `addColumn` with `TableColumn`, `createIndex` with `TableIndex`, `createForeignKey` with `TableForeignKey`, `dropTable` and so on), never with raw SQL through `queryRunner.query()`. If the API can't express a change, stop and ask the user. Check: `git grep -n "\.query(" -- apps/server/src/database/migrations` prints nothing.
- Don't create migrations with `migration:generate`: it writes raw SQL. Use it only through `yarn migration:check`, which fails when the entities differ from a migrated database and writes no file.
- `down()` undoes exactly what `up()` did. The e2e test in `test/migrations.e2e-spec.ts` runs every migration on a throwaway database, checks that the entities need no further change, and reverts.
- A migration that has reached `develop` is never edited; change the schema with a new one.

## Node.js runtime

- Use only Node APIs declared by the workspace's `@types/node` (`^24`). `yarn typecheck` fails on newer ones. No Node version is pinned yet, so never depend on behaviour of a newer local Node.
- The package is ESM. Use `import.meta.dirname` and `import.meta.filename`, never `__dirname`, `__filename` or `require`. Import built-ins with the `node:` prefix (`node:crypto`).
- Code that runs per request never blocks the event loop: no `*Sync` filesystem or crypto calls, and no long CPU loops. Move that work to `worker_threads` or a queue. Sync calls are fine at startup.
- Read the environment only in `src/config/env.ts` and `src/main.ts`. Everything else gets typed values from `ConfigService<Env, true>` with `{ infer: true }`, or from a module's `forRootAsync` factory. Check: `git grep -n "process.env" -- apps/server/src ':!apps/server/src/main.ts' ':!apps/server/src/config/env.ts'` prints nothing.
- A timer, interval, connection or subscription you start is released in `onModuleDestroy` or `beforeApplicationShutdown`. Shutdown hooks are already enabled in `configureApp()`.
- `await` or return every promise. Lint can't catch a floating promise here (type-aware rules are off), so check it when you review your own diff.
