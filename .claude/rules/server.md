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
- The server listens on `PORT` (default 3000) and allows the origins in `CORS_ORIGINS` (default `http://localhost:3001`, the web app).
