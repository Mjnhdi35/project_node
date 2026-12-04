# project_node

Yarn 4 monorepo, TypeScript everywhere. Workspaces:

- `apps/server`: NestJS API (ESM, Vitest). See `apps/server/AGENTS.md`.
- `apps/web`: Next.js app. See `apps/web/AGENTS.md`.
- `libs/eslint-config`, `libs/tsconfig`, `libs/prettier-config`: shared configs (`@project-node/*`). Change shared behaviour here, not per app.

Scripts live in each `package.json`. Root: `yarn lint` (all apps in parallel), `yarn format`, `yarn format:check`.

## Rules

- Yarn 4 only (no npm/pnpm). `nodeLinker: node-modules`; don't switch to PnP.
- `apps/server` sets `installConfig.hoistingLimits: "workspaces"` (Yarn 4's nohoist; Yarn 1 `nohoist` is ignored). Its dependencies, `@nestjs/*` included, live in `apps/server/node_modules`, so it must declare every tool it runs itself.
- One TypeScript version, `~6.0.3`, with the same range in every workspace. `typescript-eslint` and `@nestjs/cli` don't support newer yet.
- Smart App Control blocks unsigned native binaries (it rules out oxlint). Prefer pure-JS tools and don't work around the policy.
- App configs stay thin: `eslint.config.*` calls `createConfig`, `tsconfig.json` extends a `@project-node/tsconfig` preset, Prettier comes from `"prettier": "@project-node/prettier-config"` (no `.prettierrc`). Format only the files you change.
- `apps/web`: run `yarn workspace @project-node/web run next typegen` before `tsc`, or Next's global types (`LayoutProps`) are missing.

## Git and GitHub

`develop` gets squash-merged PRs. A release fast-forwards `main` to `develop`. Use the `git-workflow` skill for any branch, commit, push, PR or release work. Never push, open or merge a PR, release, or change GitHub settings unless the user asks for that specific action.
