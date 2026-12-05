---
paths:
  - "apps/server/**/*.ts"
---

# Node.js runtime (apps/server)

- Use only Node APIs declared by the workspace's `@types/node` (`^24`). `yarn typecheck` fails on newer ones. No Node version is pinned yet, so never depend on behaviour of a newer local Node.
- The package is ESM. Use `import.meta.dirname` and `import.meta.filename`, never `__dirname`, `__filename` or `require`. Import built-ins with the `node:` prefix (`node:crypto`).
- Code that runs per request never blocks the event loop: no `*Sync` filesystem or crypto calls, and no long CPU loops. Move that work to `worker_threads` or a queue. Sync calls are fine at startup.
- Read the environment only in `src/config/env.ts` and `src/main.ts`. Everything else gets typed values from `ConfigService<Env, true>` with `{ infer: true }`, or from a module's `forRootAsync` factory. Check: `git grep -n "process.env" -- apps/server/src ':!apps/server/src/main.ts' ':!apps/server/src/config/env.ts'` prints nothing.
- A timer, interval, connection or subscription you start is released in `onModuleDestroy` or `beforeApplicationShutdown`. Shutdown hooks are already enabled in `configureApp()`.
- `await` or return every promise. Lint can't catch a floating promise here (type-aware rules are off), so check it when you review your own diff.
