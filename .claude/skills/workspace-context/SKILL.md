---
name: workspace-context
description: Where things live in this monorepo and how to read only what a task needs. Use at the start of any task that reads or changes code, before searching or opening files, to pick the right workspace, folder and files instead of scanning the whole repo.
user-invocable: false
---

# Read the workspace the task is about, not the repo

Work out the target workspace first, then stay inside it. Widen the search only when the task crosses a boundary, and say so.

## 1. Pick the workspace

| The task mentions | Workspace | Read first |
| --- | --- | --- |
| API, endpoint, controller, service, module, NestJS, database access, auth | `apps/server` | `apps/server/AGENTS.md`, then the matching `apps/server/.claude/skills/nestjs-*` skill |
| page, layout, component, UI, styling, Next.js, route in the browser | `apps/web` | `apps/web/AGENTS.md` |
| lint rule, TypeScript option, Prettier option for every app | `libs/eslint-config`, `libs/tsconfig`, `libs/prettier-config` | that lib's `package.json` and its one config file |
| schema, validation shape or helper shared by apps | `libs/zod` | `libs/zod/src/index.ts`, then `.claude/rules/libs.md` |
| Postgres, pgAdmin, Docker, local services | `infra/` | `infra/compose.yaml` |
| scripts, dependencies, workspaces, CI | root | root `package.json`, `.github/workflows/` |

If the user is in a workspace folder (their terminal, or a path they pasted), that is the workspace. If the task is unclear, ask which app rather than reading both.

## 2. Know the layout before searching

- `apps/server`: NestJS, ESM, Vitest. `src/main.ts` boots the app, `src/app.module.ts` is the root module, features go in `src/<feature>/` as `<feature>.module.ts`, `.controller.ts`, `.service.ts`, with `*.spec.ts` beside them. E2E tests in `test/`. Relative imports end in `.js`.
- `apps/web`: Next.js App Router. Routes are folders under `app/` (`page.tsx`, `layout.tsx`), static files in `public/`. Next's own docs: `node_modules/next/dist/docs/` (the only place under `node_modules` you may read).
- `libs/tsconfig`, `libs/eslint-config`, `libs/prettier-config`: config files read as source. Change shared behaviour here, never per app.
- `libs/zod`: TypeScript in `src/`, exported from `src/index.ts`. It is built to `dist`, so run `yarn build:libs` after changing it.
- `infra/`: `compose.yaml`, `.env.example`, `pgadmin/servers.json`.

## 3. Search narrowly

- Give every Grep and Glob a `path` inside the workspace (`apps/server/src`, not the repo root) and a file type or glob (`*.ts`).
- Start from the entry point the task names (a route, a module, a component) and follow imports, instead of listing directories.
- Read the files you will change and the ones they import. Don't open files "for context" that the task doesn't touch.
- Don't read another app to copy a pattern unless the task asks for consistency with it.

## 4. Never read

- `node_modules/` (anywhere), except `node_modules/next/dist/docs/` for Next.js.
- Build output and caches: `dist/`, `.next/`, `coverage/`, `*.tsbuildinfo`, `.turbo/`.
- `yarn.lock` (use `yarn why <pkg>` or the workspace `package.json`), `.yarn/`.
- `.env` files (use `.env.example`).

A hook in `.claude/settings.json` blocks reads of `node_modules` and `dist` with the file tools and common shell commands. If it blocks you, find the answer another way: the package's documentation online, `yarn why <pkg>`, or the code that uses it in the workspace. Don't work around the hook.

## 5. Running commands

Run a workspace's scripts from its folder, or with `yarn workspace @project-node/<server|web|zod> run <script>` from the root. Root scripts (`yarn lint`, `yarn typecheck`) run every app and `libs/zod`; use them when the change is shared. The `nestjs-*` skills write commands with `npm` and `npx`; here, run the same script with `yarn workspace @project-node/server run <script>`, or the same binary with `yarn workspace @project-node/server exec <cmd>`.

The `nestjs-*` skills live in `apps/server/.claude/skills/`. They load the first time a file under `apps/server/` is read or edited, so read `apps/server/AGENTS.md` before invoking one.
