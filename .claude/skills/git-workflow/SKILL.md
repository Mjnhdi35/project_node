---
name: git-workflow
description: This repo's git and GitHub workflow (develop/main, branch and commit naming, PRs, fast-forward releases). Use before creating a branch, committing, pushing, opening a PR, or releasing develop to main.
---

# Git and GitHub workflow

## Ask first

Push, open/close/edit/merge a PR, release, delete a remote branch, or change GitHub settings only when the user asks for that specific action. A request to change code covers editing, verifying and (if asked) a local commit. Then report and ask. `.claude/settings.json` makes these commands prompt for confirmation as well.

## Flow

`develop` and `main` have the same linear history. `main` is just `develop` at the last release.

1. Branch from fresh `develop`:

   ```powershell
   git fetch origin
   git switch -c <type>/<short-kebab-description> origin/develop
   ```

2. Commit locally. When the user asks: push and `gh pr create --base develop`. The user merges it with **Squash and merge**, so each PR becomes one commit on `develop`.
3. Release (when the user asks): fast-forward `main` to the reviewed `develop` commit. This adds no commit and needs no back-sync.
   1. Review (optional, when the user asks): open a release PR, `gh pr create --base main --head develop`. It shows everything since the last release. Problems found in review are fixed by a normal PR into `develop`; the release PR picks them up because its head is `develop`.
   2. Release: push the exact commit that was reviewed (the PR's head SHA, or `origin/develop` when there was no review), so commits merged into `develop` during review are not released unseen:

      ```powershell
      git fetch origin
      git push origin <reviewed-sha>:refs/heads/main
      ```

      When that SHA is the release PR's head, GitHub marks the PR as merged by itself.

   Never click a merge button on a PR into `main`. GitHub has no fast-forward merge: squash and rebase both create new commits on `main` (merge commits are blocked by the ruleset), so `main` and `develop` diverge (same content, different SHAs) and the next release push is rejected. A back-sync PR from `main` into `develop` only adds another duplicate. Leave the release PR open until the push marks it merged.

   If GitHub rejects the push, `main` has commits `develop` lacks. Stop and report; never force on your own. When `git diff origin/develop origin/main` is empty (the divergence is only duplicate commits), the fix is to reset `main` to `develop`, and only after the user explicitly approves each step: close any back-sync PR, temporarily drop `non_fast_forward` from the `main` ruleset (back up its JSON first), push with a lease on the current `main` SHA, then restore the ruleset from the backup:

   ```powershell
   git push --force-with-lease=main:<current-main-sha> origin <develop-sha>:refs/heads/main
   ```

   If the diff is not empty, `main` has real changes: report them and let the user decide.

## Naming

- Branch: `<type>/<description>`, e.g. `feat/login-page`. No `claude/` prefix and no random suffix. Rename before the first push: renaming a branch with an open PR closes that PR.
- Commit / PR title: [Conventional Commits](https://www.conventionalcommits.org/) `<type>(<scope>): <summary>`. Types are `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Scope is the workspace or area. Summary is lowercase, imperative, ≤ ~72 chars. Put formatting-only changes in their own `style:` commit.

## Never

- Commit directly to `develop` or `main`, force-push them, or delete them.
- Merge a PR into `main` through GitHub (any button). A PR into `main` is only for reviewing a release from `develop`.
- Open a PR from `main` into `develop`, or into `main` from any branch other than `develop`.
- Merge a PR into `develop` with a merge commit. Squash only.

## GitHub settings

- Rulesets on `main` and `develop`: no deletion, no force-push, linear history required. A merge commit or a non-fast-forward push is rejected.
- Default branch is `develop`. Merged PR branches are deleted automatically.
