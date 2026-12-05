---
name: git-workflow
description: This repo's git and GitHub policy and procedure - branches, commits, preparing and opening a PR, squash merges, fast-forward releases and divergence fixes. Use before creating a branch, committing, pushing, opening a PR or releasing, and for questions about the branching model.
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

2. Commit locally (see below). When the user asks: push and open the PR. The user merges it with **Squash and merge**, so each PR becomes one commit on `develop`.
3. Release (when the user asks): fast-forward `main` to the reviewed `develop` commit. This adds no commit and needs no back-sync.
   1. Review (optional, when the user asks): open a release PR, `gh pr create --base main --head develop`. It shows everything since the last release. Problems found in review are fixed by a normal PR into `develop`; the release PR picks them up because its head is `develop`.
   2. Release: fast-forward `main` to the exact commit that was reviewed (the PR's head SHA, or the latest `develop` when there was no review), so commits merged into `develop` during review are not released unseen. The `Release` workflow (`.github/workflows/release.yml`) does it from GitHub, refusing anything that is not on `develop` or not a fast-forward:
      - Actions tab > Release > Run workflow on `develop`, or `gh workflow run release.yml --ref develop -f sha=REVIEWED_SHA`. After a review, always pass the PR's reviewed head SHA (`gh pr view <n> --json headRefOid`, read when the review ended). An empty `sha` releases the latest `develop`; use it only when there was no review. When the SHA is the release PR's head, GitHub marks the PR as merged.
      - There is no label trigger: a label always released the PR's current head, which moves with `develop`, not the reviewed commit.

      The manual equivalent, with the real SHA in place of `REVIEWED_SHA`:

      ```powershell
      git fetch origin
      git push origin REVIEWED_SHA:refs/heads/main
      ```

   Never click a merge button on a PR into `main`. GitHub has no fast-forward merge: squash and rebase both create new commits on `main` (merge commits are blocked by the ruleset), so `main` and `develop` diverge (same content, different SHAs) and the next release push is rejected. A back-sync PR from `main` into `develop` only adds another duplicate. Leave the release PR open until the push marks it merged.

   If GitHub rejects the push, `main` has commits `develop` lacks. Stop and report; never force on your own. When `git diff origin/develop origin/main` is empty (the divergence is only duplicate commits), the fix is to reset `main` to `develop`, and only after the user explicitly approves each step: close any back-sync PR, temporarily drop `non_fast_forward` from the `main` ruleset (back up its JSON first), push with a lease on the current `main` SHA, then restore the ruleset from the backup:

   ```powershell
   git push --force-with-lease=main:<current-main-sha> origin <develop-sha>:refs/heads/main
   ```

   If the diff is not empty, `main` has real changes: report them and let the user decide.

## Commits and pull requests

1. Before committing, the definition of done in `CLAUDE.md` holds, and `git diff` shows only what the task needed.
2. Group the changes into commits by concern (`.claude/rules/git.md`): shared config and libs first, then the apps that use them; formatting-only changes in their own `style:` commit; `package.json` with `yarn.lock`.
3. Read `git status --short`, stage files by name, and commit each group. Afterwards `git status --short` is clean, or holds only files deliberately left out (list them in the report).
4. Before a PR: `git fetch origin`, then `git merge-base --is-ancestor origin/develop HEAD`. If it fails, rebase onto `origin/develop` before the first push, or merge it after, and run `yarn verify` again.
5. Draft the PR. Title: the squash commit, `<type>(<scope>): <summary>`. Body:
   - **Summary**: what and why, per workspace
   - **How to test**: the exact commands, from setup to verify
   - **Results**: the checks you ran and their outcomes; nothing you didn't run
   - **Risks / follow-ups**
6. Push (`git push -u origin <branch>`) and open the PR only when the user's own words asked for it; otherwise show the draft and stop. Write the body to a file outside the repo and run `gh pr create --base develop --title "<title>" --body-file <file>`. Never pass `--auto` or `--admin`.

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
- The `Release` workflow pushes to `main` with `GITHUB_TOKEN` (`contents: write`, granted to its one job only). That works without a ruleset bypass because it only fast-forwards. It runs only from `develop`, and pins `actions/checkout` to a commit SHA: keep actions pinned by SHA with the version in a comment.
