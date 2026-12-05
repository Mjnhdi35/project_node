---
name: pr-preparation
description: Get a finished change ready to merge - verify it, split it into conventional commits, bring the branch up to date with develop, and draft the PR title and body. It pushes and opens the PR only when the user has asked for that. Use when the user wants to commit, push or open a PR.
when_to_use: 'The user asks to commit, push, open or prepare a PR, or swe-orchestrator reaches its pr stage.'
argument-hint: "[commit|push|pr]"
---

# PR preparation

## Preconditions

- The change is complete, and `change-review` reports no blocking finding.
- Load the `git-workflow` skill. It defines branch and commit naming, squash merging, and the push and PR permissions.

## Procedure

1. Check the branch: it is not `develop` or `main`, and it is named `<type>/<description>` (`git-workflow`).
2. Run `git fetch origin`. If `git merge-base --is-ancestor origin/develop HEAD` fails, bring the branch up to date. Rebase before the first push; after that, merge `origin/develop` instead. Then re-run the definition of done.
3. Group the changes into commits by concern (`.claude/rules/git.md`):
   - shared config and libs first, then the apps that use them
   - formatting-only changes in their own `style:` commit
   - `package.json` and `yarn.lock` together
4. Stage files by name and commit each group with a Conventional Commit message. Afterwards, `git status --short` must be clean, or hold only files that are deliberately left out (list them).
5. Draft the PR. For a workflow task, run `node .claude/workflow/bin/pr.mjs <task-id>`. It checks `gh` and the branch read-only, then writes the title and body to the task's `pr.md`. The body covers the task ID, the approved plan revision, the AC, the gate results, the review findings, the remaining risks and the artifact links, so use it as is and skip the rest of this step. Otherwise:
   - Title: `<type>(<scope>): <summary>`, which becomes the squash commit.
   - Body sections:
     - **Summary**: bullets of what and why, per workspace
     - **How to test**: the exact commands, from setup to verify
     - **Results**: the checks and their outcomes
     - **Risks / follow-ups**
6. Push (`git push -u origin <branch>`) and open the PR only if the user's own words asked for that action. Otherwise, show the draft and stop. To open the PR, run `gh pr create --base develop --title "<title>" --body-file <file>`. For a workflow task, the file is the task's `pr.md`. Otherwise, write the body to a file in your scratchpad or temp directory, never inside the repo. Never pass `--auto` or `--admin`; the guard hook denies both.
7. Merge only when the user asks, and only with `--squash`.

## Constraints

- Never commit to, push to or force-push `develop` or `main`. Never merge with a merge commit.
- Never include `.env`, build output or unrelated files in a commit.
- The PR body states only results you actually ran.

## Output

- The commits made (hash and message).
- The PR title and body: as a draft, or as the PR URL once opened.
- What is left for the user: a review, the merge, or a release.
