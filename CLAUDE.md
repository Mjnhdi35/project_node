# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

A Yarn 4 monorepo. The root `package.json` is `private` and declares the workspaces `apps/*` and `libs/*`:

- `apps/server`: NestJS API (Vitest for tests).
- `apps/web`: Next.js app.
- `libs/eslint-config` (`@project-node/eslint-config`): the shared ESLint config every app uses.
- `libs/tsconfig` (`@project-node/tsconfig`): shared `tsconfig` presets (`base.json`, `nestjs.json`, `nextjs.json`).
- `libs/prettier-config` (`@project-node/prettier-config`): the shared Prettier config.

Everything is TypeScript. All workspaces use one TypeScript version, `~6.0.3`, declared in the root and in every workspace that needs it (`apps/server` must declare its own because it isn't hoisted). Keep the ranges identical when upgrading. Stay on 6.0.x for now: `typescript-eslint` supports `<6.1`, `@nestjs/cli` pins `~6.0`, and TypeScript 7 is the native (Go) compiler, which Smart App Control may block like other unsigned binaries.

## Package manager

- Use **Yarn 4** (pinned via `packageManager` in `package.json`, provided by Corepack). Do not use npm or pnpm here; they would create a conflicting lockfile.
- **Plug'n'Play is deliberately disabled**: `.yarnrc.yml` sets `nodeLinker: node-modules`, so dependencies live in a normal `node_modules`. Do not switch back to PnP or add `.pnp.cjs`.
- Workspaces reference each other with the `workspace:` protocol, e.g. `"@project-node/eslint-config": "workspace:^"`.
- **`apps/server` is not hoisted**: its `package.json` sets `"installConfig": { "hoistingLimits": "workspaces" }`, so all of its dependencies (including every `@nestjs/*` package) live in `apps/server/node_modules`. This is Yarn 4's replacement for Yarn 1's `workspaces.nohoist`, which Yarn 4 ignores (it only warns `YN0057`). Yarn 4 has no per-package nohoist; the limit applies to the whole workspace.

## Commands

```powershell
yarn install                              # install / relink all workspaces
yarn workspaces list                      # show detected workspaces
yarn workspace <name> add <pkg>           # add a dependency to one workspace
yarn workspace <name> run <script>        # run a script in one workspace
yarn workspaces foreach -A run <script>   # run a script in every workspace that has it
yarn lint                                 # lint all apps/* in parallel
yarn workspace @project-node/server run lint   # lint one app
yarn workspace @project-node/server run test   # server unit tests (Vitest)
yarn workspace @project-node/server run test src/app.controller.spec.ts   # a single test file
yarn format:check                         # check formatting of the whole repo (read-only)
yarn format                               # format the whole repo
yarn workspace @project-node/web run next typegen   # generate Next route types (needed before tsc on web)
```

### TypeScript

- Each app's `tsconfig.json` extends a preset from `@project-node/tsconfig` and only adds app-specific options: `outDir`/`rootDir`/`types` for the server, `paths`/`include` for web. Put options shared by more than one app in the preset.
- `outDir`, `rootDir`, `paths` and `include` resolve relative to the file that sets them, so keep them in the app's own `tsconfig.json`, never in a preset.
- `apps/web` uses Next's generated global types (`LayoutProps`, `PageProps`); `tsc` reports them missing until `next typegen` (or `next dev`/`next build`) has written `.next/types`.

### Formatting

- Prettier config lives in `libs/prettier-config/index.js` (`singleQuote`, `trailingComma: "all"`). The root and each app point to it with `"prettier": "@project-node/prettier-config"` in `package.json`; don't add `.prettierrc` files.
- Prettier skips everything in `.gitignore` plus `.prettierignore` (`.claude/`, `.yarn/`, `yarn.lock`, `next-env.d.ts`).
- Don't run `yarn format` on files outside the task: reformatting unrelated files makes diffs hard to review. Format only the files you changed (`yarn prettier --write <files>`).

### Linting

- ESLint only (flat config). Do not add oxlint or other linters that ship native binaries: Smart App Control blocks them (see **Environment notes**).
- The shared config is `libs/eslint-config/index.js`: `@eslint/js` recommended + `typescript-eslint` recommended (not type-aware), for `.js/.mjs/.cjs/.ts/.tsx`. It exports `createConfig({ env, ignores })`; `env` is `"node"`, `"browser"` or both.
- Each app has a one-line `eslint.config.*` that calls `createConfig`, and a `lint` script `eslint .`. Change rules in the shared config, not per app, unless an app really differs.

## Git workflow (GitHub)

Two long-lived branches on `origin`:

| Branch    | Role                                    | Receives changes from              |
| --------- | --------------------------------------- | ---------------------------------- |
| `develop` | Integration branch; all day-to-day work | PRs from work branches             |
| `main`    | Stable / release branch                 | Only PRs from `develop` (releases) |

Day-to-day flow:

1. `git fetch origin`, then branch from `origin/develop` (see **Branch names**).
2. Commit locally following **Commit messages**, report the result, and **stop**. Push the work branch only when the user asks; open a PR (`--base develop`, titled in Conventional Commit form, since it becomes the squash commit) only when the user asks.
3. The user reviews and squash-merges it. GitHub deletes the work branch automatically.
4. Release: a PR from `develop` into `main` (`--base main --head develop`), titled e.g. `chore(release): <summary>`, merged with a merge commit.
5. After a release is merged, and once the user asks for it, fast-forward `develop` to `main` so the two point at the same commit:
   ```powershell
   git fetch origin
   git push origin origin/main:refs/heads/develop
   ```
   This adds no commit and changes no content. It is the **only** direct push allowed on `develop`, and only when `git merge-base --is-ancestor origin/develop origin/main` succeeds.

Rules:

- **Nothing leaves this machine without an explicit request.** Claude does not push, open/close/edit a PR, merge, delete remote branches, or change GitHub settings (rulesets, default branch, repo options) unless the user asks for that specific action in the current conversation. A request to change code ("switch to ESLint", "fix the lint error") covers editing, verifying and, if asked, committing locally, never pushing or opening a PR. This file describing a step (e.g. "open a PR") is not a request to do it. When the local work is done, report it and ask whether to push / open a PR.
- **Claude never merges a pull request** (into `develop` or `main`) and never enables auto-merge unless the user explicitly asks for that specific PR. The user merges.
- Never commit directly to `main` or `develop`, and never force-push or delete them. Apart from the post-release fast-forward above, every change goes through a pull request.
- Every change lands in `develop` first and reaches `main` only through a release PR from `develop`. A work branch never targets `main`, urgent fixes included (`fix/*` → `develop` → release).
- If `main` ever gets ahead of `develop` with real changes (something merged into `main` by mistake), open a PR from `main` into `develop` and merge it with a merge commit before other work.

GitHub settings that back this up:

- Default branch: `develop`. Merged PR branches are deleted automatically.
- Merge commits use the PR title and body as their message, so release merges follow the commit rules too.
- Ruleset "main": no deletion, no force-push, changes only via PR (0 approvals required, review threads resolved, merge-commit only), no bypass actors. A direct push to `main` is rejected. It cannot restrict which branch a PR comes from, and it cannot require approval because the user and the agent share one GitHub account. "Only from `develop`" and "only the user merges" are therefore enforced by these instructions, not by GitHub.
- Ruleset "develop": no deletion, no force-push, no bypass actors. PRs are not required by GitHub (so the release fast-forward works), but are required by these instructions.

## Commit messages

Every commit (including ones made from a worktree session) follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<optional scope>): <short imperative summary>
```

- Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scope is the workspace or area touched, e.g. `feat(web): add login page`, `chore(repo): configure yarn workspaces`.
- Summary in lowercase imperative, no trailing period, at most ~72 characters. Add a body after a blank line when the why isn't obvious.
- Breaking changes: add `!` after the type/scope (`feat(api)!: ...`) and a `BREAKING CHANGE:` footer.
- Never use vague messages such as `update`, `fix stuff` or `wip`.

## Branch names

Work branches are named `<type>/<short-kebab-description>`, using the commit types above, e.g. `feat/login-page`, `fix/yarn-lockfile`, `docs/api-readme`.

- No random suffixes (`-cc937d`) and no tool prefix (`claude/`).
- Claude Code worktree sessions start on an auto-generated `claude/<name>` branch cut from the local main checkout, which may be stale or on another branch. Before the first commit, always fetch and move to a correctly named branch on top of `origin/develop`:
  ```powershell
  git fetch origin
  git switch -c <type>/<description> origin/develop
  ```
  If commits already exist, rename instead (`git branch -m <type>/<description>`) and rebase them onto `origin/develop`.
- Fix the name before the first push. Renaming a branch on GitHub while it is the head of an open PR **closes that PR** (GitHub does not move it), so a wrongly named pushed branch means opening a new PR from the renamed branch.

## Environment notes (Windows)

- Node is managed by nvm-windows (`C:\nvm4w\nodejs`), with Corepack enabled.
- Smart App Control is on and has blocked some unsigned native binaries (for example, the Corepack-downloaded pnpm 12 `.exe`). If a tool fails with "An Application Control policy has blocked this file", that is the cause. Don't try to work around the policy.
