# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project state

This is a freshly initialized Node.js project with no source code, dependencies, or commits yet. `package.json` is the `npm init` default:

- Module system: CommonJS (`"type": "commonjs"`), so use `require`/`module.exports` unless this is changed.
- Declared entry point: `index.js` (does not exist yet).
- No build, lint, or test tooling is configured. `npm test` is a placeholder that exits with an error.

## Commands

```powershell
npm install        # install dependencies (none yet)
node index.js      # run the entry point once it exists
```

When you add a test runner, linter, or build step, add its scripts to `package.json` and record them here, including how to run a single test.
