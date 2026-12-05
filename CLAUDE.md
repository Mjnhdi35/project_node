# project_node

Yarn 4 monorepo, TypeScript everywhere. Workspaces:

- `apps/server`: NestJS API (ESM, Vitest). See `apps/server/AGENTS.md`.
- `apps/web`: Next.js app. See `apps/web/AGENTS.md`.
- `libs/eslint-config`, `libs/tsconfig`, `libs/prettier-config`: shared configs (`@project-node/*`). Change shared behaviour here, not per app.
- `libs/zod` (`@project-node/zod`): shared Zod schemas, built to its `dist` with `tsc`. Import `z` from it, not from `zod`, so every workspace shares one Zod instance. Build it before the apps use it: `yarn build:libs` at the root, after `yarn install` and after changing a lib.

Scripts live in each `package.json`. Root: `yarn build:libs` (cleans and builds every lib with a `build` script), `yarn lint` and `yarn typecheck` (all apps and `libs/zod` in parallel; each workspace also has its own), `yarn format:write` / `yarn format:check` (scoped to the folder you run them from, so `apps/server` checks only the server), `yarn infra:up` / `infra:down` / `infra:logs` (local Postgres and pgAdmin from `infra/compose.yaml`).

## Rules

- Yarn 4 only (no npm/pnpm). `nodeLinker: node-modules`; don't switch to PnP.
- `apps/server` sets `installConfig.hoistingLimits: "workspaces"` (Yarn 4's nohoist; Yarn 1 `nohoist` is ignored). Its dependencies, `@nestjs/*` included, live in `apps/server/node_modules`, so it must declare every tool it runs itself.
- One TypeScript version, `~6.0.3`, with the same range in every workspace. `typescript-eslint` and `@nestjs/cli` don't support newer yet.
- App configs stay thin: `eslint.config.*` calls `createConfig`, `tsconfig.json` extends a `@project-node/tsconfig` preset, Prettier lives only at the root: the root `package.json` `"prettier"` key, `.prettierignore` and the `prettier` dependency; apps declare none of these (no `.prettierrc`). Format only the files you change.
- `apps/web`: `tsc` needs `next typegen` first, or Next's global types (`LayoutProps`) are missing. Its `typecheck` script does both.

## Working in this repo

- Use the `workspace-context` skill before reading code: pick the workspace the task is about and search only inside it.
- Use the `complete-code` skill for coding tasks: finished code only, no TODOs, placeholder comments or stubs. If something can't be finished, say so in the reply instead.
- Don't read `node_modules/` (except `node_modules/next/dist/docs/`) or build output (`dist/`, `.next/`). A hook (`.claude/hooks/block-deps-read.mjs`) enforces it.

## Git and GitHub

`develop` gets squash-merged PRs. A release fast-forwards `main` to `develop`. Use the `git-workflow` skill for any branch, commit, push, PR or release work. Never push, open or merge a PR, release, or change GitHub settings unless the user asks for that specific action.
