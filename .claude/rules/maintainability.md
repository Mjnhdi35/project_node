# Maintainability

- Change only what the task needs. Report the refactors, renames and dependency bumps you notice instead of folding them into the change. Check: every file in `git diff --stat` was needed for the task.
- Format only the files you changed: `yarn prettier --write --ignore-unknown <files>`. Never run Prettier or `eslint --fix` over a whole folder.
- Remove what you replace: the old file, export, script or dependency goes in the same change. Check: `git grep -n <old name>` finds nothing after a rename or removal.
- The change that alters a behaviour also updates the doc that describes it:
  - a workspace, root script or setup step: `CLAUDE.md`
  - an environment variable: the app's env schema and `.env.example`
  - how to run or test an app: that app's `README.md`
- Each rule lives in one place. When a rule in `.claude/rules/` or a skill covers a topic, other files link to it rather than restating it.
- Don't edit framework-generated agent files: `apps/server/AGENTS.md`, and the blocks between `nextjs-agent-*` markers in `apps/web/AGENTS.md`. Repo-specific rules go in `.claude/rules/`.
- Hand back code that runs as written. No `TODO`, `FIXME`, stubs (`throw new Error('Not implemented')`, hard-coded returns, empty `catch {}`), placeholder comments (`// handle errors`, `// ... existing code ...`) or commented-out code. If something can't be finished (a missing decision, an unknown API, work outside the task), stop and say what is missing instead. Check: `git diff -U0 HEAD -- '*.ts' '*.tsx' '*.js' '*.mjs' | grep -nE '^\+.*(TODO|FIXME|XXX|HACK|[Nn]ot implemented)'` prints nothing.
- Comment only what the code can't say: a non-obvious reason or constraint, in one line. Never narrate the change (`// added for X`) or restate the code.
