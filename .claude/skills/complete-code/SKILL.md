---
name: complete-code
description: Write complete, working code with no placeholder comments, TODOs or stubs left for later. Use for every task that writes or changes code in this repo (features, fixes, refactors, tests, config).
user-invocable: false
---

# Finish the code, don't describe it

Every change you hand back runs as written. A comment or TODO that stands in for work you didn't do is not allowed.

## Never write

- `TODO`, `FIXME`, `XXX`, `HACK` or "implement later" in any form.
- Placeholder comments instead of code: `// add validation here`, `// handle errors`, `// rest of the logic`, `// ... existing code ...`, `/* same as above */`.
- Stubs that pretend to work: `throw new Error('Not implemented')`, a function that returns a hard-coded value, an empty `catch {}`, a test with no assertion or marked `.skip` / `.todo`.
- Comments that repeat what the code says (`// increment i`, `// call the service`, `// constructor`), and comments that narrate your change (`// added for issue X`, `// changed from Y`). The diff and the commit message carry that.
- Commented-out code.

## Do

- Implement every branch the task needs: validation, error paths, edge cases, and the tests that cover them.
- Make code explain itself with names and small functions instead of comments.
- Write a comment only for something the code cannot say: a non-obvious reason or constraint (a workaround for a library bug with its link, a security or ordering requirement). One short line, about why, not what.
- When editing a file, write the whole new version of the code you touch. Never elide unchanged parts with `...` in a file.

## When you can't finish

If the task is too big, blocked (missing requirement, unknown API, a decision only the user can make), or needs work outside its scope: stop and say so in your reply, listing exactly what is missing. Don't paper over it with a TODO or a stub. Leaving a part out is fine when you tell the user; hiding it in the code is not.

## Before you report done

Search the code you changed for the patterns above and remove any you added. `git diff -U0 HEAD -- '*.ts' '*.tsx' '*.js' '*.mjs' | grep -nE '^\+.*(TODO|FIXME|XXX|HACK|[Nn]ot implemented|\.skip\(|\.todo\()'` must print nothing. Search new, untracked files directly. Then meet the definition of done in `CLAUDE.md`.
