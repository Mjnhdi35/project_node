---
name: git-workflow
description: This repo's git and GitHub workflow (develop/main branches, branch and commit naming, PRs, releases). Use before creating a branch, committing, pushing, opening or editing a PR, preparing a release, or syncing develop with main.
---

# Git and GitHub workflow

## Ask first

Never push, open/close/edit/merge a PR, delete a remote branch, or change GitHub settings unless the user asked for that specific action in this conversation. Asking to change code covers editing, verifying and (only if asked) committing locally. When the work is done, report and ask whether to push or open a PR. `.claude/settings.json` makes these commands prompt; never treat the prompt as a reason to skip asking.

## Branches

| Branch    | Role                        | Receives                             |
| --------- | --------------------------- | ------------------------------------ |
| `develop` | Integration, default branch | Squash-merged PRs from work branches |
| `main`    | Release                     | Merge-commit PRs from `develop` only |

Start every task from fresh `develop` (worktrees are cut from a local checkout that may be stale):

```powershell
git fetch origin
git switch -c <type>/<short-kebab-description> origin/develop
```

- Name: `<type>/<description>`, same types as commits (`feat/login-page`, `fix/yarn-lockfile`). No `claude/` prefix, no random suffix. Rename before the first push: renaming a pushed branch that heads an open PR closes the PR.
- Never commit to, force-push, or delete `main`/`develop`. Fixes go `fix/*` → `develop` → release, never straight to `main`.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <summary>`

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.
- Scope: workspace or area (`server`, `web`, `eslint-config`, `repo`).
- Summary: lowercase, imperative, no period, ≤ ~72 chars. Body explains why when it isn't obvious. Breaking change: `!` after the type plus a `BREAKING CHANGE:` footer.
- Keep formatting-only changes in their own `style:` commit.

## Pull requests (only when asked)

- Work branch → `develop`: `gh pr create --base develop`, title in commit format (it becomes the squash commit). The user merges with **Squash and merge**.
- Release → `main`: `gh pr create --base main --head develop`, title `chore(release): <summary>`. The user merges with **Create a merge commit** (the only method `main` allows).
- After a release merges, and only when the user asks, fast-forward `develop` so both branches point at the same commit:

  ```powershell
  git fetch origin
  git merge-base --is-ancestor origin/develop origin/main  # must succeed
  git push origin origin/main:refs/heads/develop
  ```

  This is the only direct push to `develop` that is allowed.

- If `main` gets real changes `develop` lacks, open a PR `main` → `develop` and merge it with a merge commit.

## What GitHub enforces

- `main` ruleset: no deletion, no force-push, PR required (0 approvals, threads resolved, merge commit only), no bypass.
- `develop` ruleset: no deletion, no force-push. PRs are not required by GitHub, only by this workflow.
- Default branch `develop`. Merged branches are deleted automatically. Merge commits take the PR title and body.
- GitHub cannot restrict a PR's source branch or require approval (the user and Claude share one account), so "only `develop` → `main`" and "only the user merges" rely on this skill.
