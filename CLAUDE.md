# project_node

Yarn 4 monorepo, TypeScript, ESM. Engineering rules live in `.claude/rules/`:

- Loaded every session: `architecture`, `security`, `git`, `maintainability`, `dependencies`.
- Loaded when you read or edit a matching file: `typescript`, `server`, `web`, `libs`, `testing`, `ci`.

A rule with a `Check:` is verified by running it. Verify a rule without one by reading your own diff before you report.

## Workspaces

| Path                                                          | Package                | What                                        |
| ------------------------------------------------------------- | ---------------------- | ------------------------------------------- |
| `apps/server`                                                 | `@project-node/server` | HTTP API on NestJS 12 and Express 5         |
| `apps/web`                                                    | `@project-node/web`    | Next.js 16 App Router, React 19, Tailwind 4 |
| `libs/zod`                                                    | `@project-node/zod`    | Shared Zod schemas, built to `dist`         |
| `libs/tsconfig`, `libs/eslint-config`, `libs/prettier-config` | `@project-node/*`      | Shared configs, used as source              |
| `infra/`                                                      | none                   | Local Postgres and pgAdmin (Docker Compose) |

Work inside the workspace the task is about: start from its `AGENTS.md` (server, web) and the entry point the task names, and follow imports. Search with a `path` inside that workspace, not from the repo root.

## Commands (from the root)

- First setup, and after any change in `libs/zod`: `yarn install`, then `yarn build:libs`.
- Lint, typecheck and unit-test the apps and `libs/zod`: `yarn lint`, `yarn typecheck`, `yarn test`. Each workspace also has its own (`yarn workspace @project-node/<name> <script>`). `apps/web` has no tests yet.
- E2E tests: `yarn test:e2e` (the server's).
- Everything a change needs before a PR: `yarn verify` (build libs, lint, typecheck, unit tests, guard tests, Prettier on the whole repo).
- Format: `yarn format:check` or `yarn format:write`, scoped to the folder you run them from.
- Local services: `yarn infra:up`, `infra:down`, `infra:logs`.
- Database (needs `yarn infra:up` and `DATABASE_URL` in `apps/server/.env`): `yarn workspace @project-node/server migration:run`, also `migration:show`, `migration:revert`, `migration:create <path>` and `migration:check`. Server e2e tests need the local Postgres too. Details: `apps/server/README.md`.
- The guard hook's tests: `yarn hooks:test`.

## How to work

Pick the smallest process that fits the task, and say which one in a line.

- **Simple** (a typo, a small UI or config tweak, a contained bug fix): read the code involved, change it, run the checks of the workspace you touched, report.
- **Medium** (a new endpoint, a change to one module): state the scope and a short plan in the reply, implement with tests, review your own diff, run `yarn verify` (plus `yarn test:e2e` when server routes or the database changed). Use `bug-investigation` for a bug whose cause isn't obvious.
- **Complex** (architecture, auth, the database schema, security, new dependencies, contracts between apps): use `planning` and wait for the user's go-ahead before editing. Implement with tests, run `yarn verify` and the e2e tests, then run `change-review`, and the `security-reviewer` agent when its paths changed. Fix what they find.

Whatever the size: change only the files the task needs, and read `git diff` and `git status --short` before you report. A plan approval is not a security control; the guard hook and the permission rules enforce those regardless.

## Definition of done

A code change is done when these hold:

- A behaviour change comes with a test that fails without it (in `apps/web`, which has no test runner, say how you verified it instead).
- Every workspace it touches passes each of `lint`, `typecheck`, `test` and, when the change reaches it, `test:e2e`. Run `yarn build:libs` first if a lib changed.
- `yarn prettier --check --ignore-unknown <changed files>` is clean.
- `git diff` holds only what the task needed.

When you report, list the commands you ran and their results, and name any check you couldn't run and why. Never call work finished while a check fails or didn't run.

## Skills and agents

- `planning`: complex changes, before code. `bug-investigation`: reproduce, find the root cause, fix with a regression test. `change-review`: a fresh-context review of the branch. `git-workflow`: branches, commits, PRs and releases.
- `security-reviewer` (`.claude/agents/`): a read-only security review, for the paths listed in its description.
- `nestjs-*` (in `apps/server/.claude/skills/`, generated): framework guidance for the server. They load once a file under `apps/server/` has been read.
- The built-in `/code-review` stays available for deeper reviews.

## Guard hook

`.claude/hooks/guard.mjs` checks every shell command, file read and file write before it runs (`.claude/settings.json`). It blocks reading or writing `.env` files and keys, writing content that looks like a secret, reading `node_modules/` or `dist/` (except `node_modules/next/dist/docs/`), commits on and pushes to `develop`/`main`, force-pushes and deletes of them, `--no-verify`, `gh pr merge --auto/--admin`, recursive deletes of the repo, `.git` or a drive root, piping downloads into a shell, and `npm`/`npx`. It asks before `reset --hard`, `clean -f`, `add -A`, deleting Docker volumes, and edits to `.claude/settings*.json` or `.claude/hooks/`. If the guard blocks you, find another way to do the task; never work around it.

## Never

- Push, open, edit or merge a PR, release, or change GitHub settings unless the user asks for that action.
- Read or write `.env` files, or write anything that looks like a secret.
- Change `.claude/settings*.json` or `.claude/hooks/` unless the task is about them.
- Use npm or pnpm, or switch Yarn to PnP.
