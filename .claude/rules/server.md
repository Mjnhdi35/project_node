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

## Node.js runtime

- Use only Node APIs declared by the workspace's `@types/node` (`^24`). `yarn typecheck` fails on newer ones. No Node version is pinned yet, so never depend on behaviour of a newer local Node.
- The package is ESM. Use `import.meta.dirname` and `import.meta.filename`, never `__dirname`, `__filename` or `require`. Import built-ins with the `node:` prefix (`node:crypto`).
- Code that runs per request never blocks the event loop: no `*Sync` filesystem or crypto calls, and no long CPU loops. Move that work to `worker_threads` or a queue. Sync calls are fine at startup.
- Read the environment only in `src/config/env.ts` and `src/main.ts`. Everything else gets typed values from `ConfigService<Env, true>` with `{ infer: true }`, or from a module's `forRootAsync` factory. Check: `git grep -n "process.env" -- apps/server/src ':!apps/server/src/main.ts' ':!apps/server/src/config/env.ts'` prints nothing.
- A timer, interval, connection or subscription you start is released in `onModuleDestroy` or `beforeApplicationShutdown`. Shutdown hooks are already enabled in `configureApp()`.
- `await` or return every promise. Lint can't catch a floating promise here (type-aware rules are off), so check it when you review your own diff.
