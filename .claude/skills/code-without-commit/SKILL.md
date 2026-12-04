---
name: code-without-commit
description: How to write or change code in this repo without creating git history. Use for any coding task (feature, fix, refactor, config, docs) unless the user explicitly asks for a commit, push or PR in that request.
---

# Write code, leave the commit to the user

A request to write or change code covers editing files and verifying them. It does not cover git history. The user reviews the diff and decides when to commit.

## Do

- Edit only the files the task needs (see the `workspace-context` skill for where they are).
- Verify in the workspace you changed, from that folder: `yarn lint`, `yarn typecheck`, `yarn format:check`, and the app's tests when behaviour changed (`yarn test` in `apps/server`).
- Format only the files you touched: `yarn prettier --write <files>`.
- Finish with a short report: which files changed and why, what you ran and the result, anything left unverified. Then ask whether to commit.

## Don't, unless the user asks for it in this request

- `git commit`, `git commit --amend`, `git stash`, `git reset`, `git rebase`, `git checkout -- <file>`, `git restore`, `git clean`, `git push`.
- `git add` to "prepare" a commit. Leave the working tree unstaged so the user sees the full diff.
- Creating, switching or renaming branches. Work on the branch that is checked out; if it is `develop` or `main`, say so and ask before changing anything.
- Reverting or "tidying" changes you did not make. Uncommitted changes that were there before you started belong to the user.

`git status`, `git diff` and `git log` are fine: they only read.

## When the user does ask for a commit

Follow the `git-workflow` skill: a `<type>/<description>` branch from fresh `develop`, a Conventional Commits message, and a separate `style:` commit for formatting-only changes. A commit request is not a push or PR request.
