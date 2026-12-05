---
paths:
  - ".github/**"
---

# GitHub workflows

- A workflow sets `permissions: {}` at the top and grants each job only the scopes it needs.
- Pin every action to a full commit SHA, with its version in a comment: `uses: actions/checkout@<sha> # v7`.
- Pass inputs and other untrusted values to `run:` steps through `env:`, and validate them in the script. Never interpolate `${{ ... }}` directly into a shell command.
- Never change `release.yml` so it can push anything other than a fast-forward of `main` to a commit on `develop` (see the `git-workflow` skill).
