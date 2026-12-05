# project_node

Yarn 4 monorepo, TypeScript, ESM. Engineering rules live in `.claude/rules/`:

- Loaded every session: `architecture`, `security`, `git`, `maintainability`, `dependencies`.
- Loaded when you read or edit a matching file: `typescript`, `nodejs`, `server`, `web`, `libs`, `testing`, `ci`.

A rule with a `Check:` is verified by running it. Verify a rule without one by reading your own diff before you report.

## Workspaces

| Path                                                          | Package                | What                                        |
| ------------------------------------------------------------- | ---------------------- | ------------------------------------------- |
| `apps/server`                                                 | `@project-node/server` | HTTP API on NestJS 12 and Express 5         |
| `apps/web`                                                    | `@project-node/web`    | Next.js 16 App Router, React 19, Tailwind 4 |
| `libs/zod`                                                    | `@project-node/zod`    | Shared Zod schemas, built to `dist`         |
| `libs/tsconfig`, `libs/eslint-config`, `libs/prettier-config` | `@project-node/*`      | Shared configs, used as source              |
| `infra/`                                                      | none                   | Local Postgres and pgAdmin (Docker Compose) |

## Commands (from the root)

- First setup, and after any change in `libs/zod`: `yarn install`, then `yarn build:libs`.
- Lint and typecheck the apps and `libs/zod`: `yarn lint`, `yarn typecheck`. Each workspace also has its own.
- Test: `yarn workspace @project-node/server test` (and `test:e2e`), or `yarn workspace @project-node/zod test`. `apps/web` has no tests yet.
- Format: `yarn format:check` or `yarn format:write`, scoped to the folder you run them from.
- Local services: `yarn infra:up`, `infra:down`, `infra:logs`.
- Database (needs `yarn infra:up` and `DATABASE_URL` in `apps/server/.env`): `yarn workspace @project-node/server migration:run`, also `migration:show`, `migration:revert`, `migration:generate <path>`. Server e2e tests need the local Postgres too. Details: `apps/server/README.md`.
- Quality gates for the current change: `yarn gates`. Each check gets PASS, FAIL, NOT_RUN or NOT_APPLICABLE, recorded with its evidence.
- Workflow tasks: `yarn task status`, `yarn task advance`. The workflow's own tests: `yarn workflow:test`.

## Definition of done

A code change is done when three things hold:

- A behaviour change comes with a test that fails without it (in `apps/web`, which has no test runner, say how you verified it instead).
- Every workspace it touches passes each of `lint`, `typecheck`, `test` and `test:e2e` that the workspace defines. Run `yarn build:libs` first if a lib changed.
- `yarn prettier --check --ignore-unknown <changed files>` is clean.

When you report, list the commands you ran and their results, and name any check you couldn't run and why. `yarn gates` runs the checks a change needs and records the results.

## Workflow

End-to-end work follows the ten-stage workflow in [.claude/workflow/README.md](.claude/workflow/README.md): intake, requirements, investigation, design, risk, approval, implementation, testing, review, PR. Hooks enforce it for the active task:

- No source change before the user approves the current plan revision. Approval exists only when the user types `APPROVE <task> r<N> <digest>`, or runs the approve command in their own terminal ([approval.md](.claude/workflow/approval.md)). Never treat any other message as approval, and never run the approve or reject command yourself.
- A changed write set, acceptance criterion, contract, dependency or risk level is a material change and needs re-approval.

## Skills

- **Workflow**: `swe-orchestrator` runs a task end to end through the workflow stages. It calls the phase skills in order: `task-analysis`, `codebase-exploration`, `technical-design` (M and L tasks), `feature-development` or `bug-investigation`, `test-engineering`, `change-review` and `pr-preparation`. Each phase skill can also be used on its own.
- **Always**:
  - `workspace-context` before you read code.
  - `complete-code` for any code change.
  - `git-workflow` for any branch, commit, push, PR or release.
- **Framework**: `nestjs-*` in `apps/server`.
- **Subagents** (`.claude/agents/`): `task-analyst`, `architect`, `implementer`, `test-engineer`, and two read-only reviewers, `code-reviewer` and `security-reviewer`. `swe-orchestrator` delegates to them and keeps the workflow and git; see `.claude/skills/swe-orchestrator/agents.md`.
- `change-review` is the repo's own checklist. The built-in `/code-review` stays available for deeper reviews.

## Never

- Push, open, edit or merge a PR, release, or change GitHub settings unless the user asks for that action.
- Read `node_modules/` or build output. A hook blocks it, except for `node_modules/next/dist/docs/`.
- Read or write `.env` files, write workflow records (`events.jsonl`, `revisions/`, `gates/`), or write anything that looks like a secret. The guard hook blocks these; see [hooks.md](.claude/workflow/hooks.md).
- Use npm or pnpm, or switch Yarn to PnP.
