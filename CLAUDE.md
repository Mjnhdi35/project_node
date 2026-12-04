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

## Environment notes (Windows)

- Node is managed by nvm-windows (`C:\nvm4w\nodejs`), with Corepack enabled.
- Smart App Control is on and has blocked some unsigned native binaries (for example, the Corepack-downloaded pnpm 12 `.exe`). If a tool fails with "An Application Control policy has blocked this file", that is the cause. Don't try to work around the policy.
