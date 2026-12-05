# Git

Use the `git-workflow` skill for branch and commit naming, PRs and releases. These rules add what must hold at every commit:

- Never commit on `develop` or `main`. Check: `git branch --show-current` is neither.
- Each commit covers one concern. Formatting-only changes go in their own `style:` commit.
- A dependency change commits `package.json` and `yarn.lock` together.
- Read `git status --short`, then stage files by name. Never stage `.env`, build output, `*.tsbuildinfo`, `coverage/`, or a file the task didn't need.
- Before you open a PR, two things hold:
  - The definition of done in `CLAUDE.md` holds for every workspace the branch touches.
  - The branch contains the current `origin/develop`. Check: `git fetch origin && git merge-base --is-ancestor origin/develop HEAD` exits 0.
