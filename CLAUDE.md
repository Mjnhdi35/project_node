# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

A Yarn 4 monorepo skeleton with no source code yet. The root `package.json` is `private` and declares the workspaces `apps/*` and `packages/*`; those folders don't exist until the first workspace is added.

## Package manager

- Use **Yarn 4** (pinned via `packageManager` in `package.json`, provided by Corepack). Do not use npm or pnpm here; they would create a conflicting lockfile.
- **Plug'n'Play is deliberately disabled**: `.yarnrc.yml` sets `nodeLinker: node-modules`, so dependencies live in a normal `node_modules`. Do not switch back to PnP or add `.pnp.cjs`.
- Workspaces reference each other with the `workspace:` protocol, e.g. `"@scope/lib": "workspace:^"`.

## Commands

```powershell
yarn install                              # install / relink all workspaces
yarn workspaces list                      # show detected workspaces
yarn workspace <name> add <pkg>           # add a dependency to one workspace
yarn workspace <name> run <script>        # run a script in one workspace
yarn workspaces foreach -A run <script>   # run a script in every workspace that has it
```

No build, lint or test tooling is configured yet. Add it here once it exists, including how to run a single test.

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

## Git workflow (GitHub)

Two long-lived branches on `origin`:

| Branch    | Role                                         | Receives changes from                       |
|-----------|----------------------------------------------|---------------------------------------------|
| `develop` | Integration branch; all day-to-day work      | PRs from work branches                      |
| `main`    | Stable / release branch                      | Only PRs from `develop` (releases)          |

- Never commit or push directly to `main` or `develop`, and never force-push them. Every change goes through a pull request.
- Every change lands in `develop` first, then reaches `main` only through a release PR from `develop`. A work branch never targets `main`.
- Work branches start from the latest `origin/develop`, and their PRs target `develop` (`develop` is the repo's default branch, so `gh pr create` targets it by default; still pass `--base develop` explicitly). Only a release PR uses `--base main`.
- Releases: a PR from `develop` into `main`, merged with a merge commit (not squash) so both branches keep the same history.
- Urgent fixes follow the same path: `fix/<description>` from `origin/develop`, PR into `develop`, then a release PR `develop` → `main`.
- If `main` ever gets ahead of `develop` (a PR merged into `main` by mistake), sync it back with a PR from `main` (or a branch cut from it) into `develop` before other work.
- Squash-merge work-branch PRs into `develop`; the squash commit message must follow the commit rules below (the PR title usually becomes it, so title PRs in Conventional Commit form).
- Delete the work branch after its PR is merged.
- `main` is enforced on GitHub by the repository ruleset "main": no deletion, no force-push, changes only via PR (0 approvals required, all review threads resolved, merge-commit only), with no bypass actors. A direct push to `main` is rejected; open a PR instead. The ruleset cannot restrict which branch a PR comes from, so "only from `develop`" is followed by convention. `develop` is not protected yet, so the rules above are followed by convention there.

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
- Claude Code worktree sessions start on an auto-generated `claude/<name>` branch cut from the main checkout (usually `main`). Before the first commit, move to a correctly named branch on top of `develop`:
  ```powershell
  git fetch origin
  git switch -c <type>/<description> origin/develop
  ```
  If commits already exist, rename instead (`git branch -m <type>/<description>`) and rebase them onto `origin/develop`.
- Fix the name before the first push. Renaming a branch on GitHub while it is the head of an open PR **closes that PR** (GitHub does not move it), so a wrongly named pushed branch means opening a new PR from the renamed branch.

## Environment notes (Windows)

- Node is managed by nvm-windows (`C:\nvm4w\nodejs`), with Corepack enabled.
- Smart App Control is on and has blocked some unsigned native binaries (for example, the Corepack-downloaded pnpm 12 `.exe`). If a tool fails with "An Application Control policy has blocked this file", that is the cause. Don't try to work around the policy.
