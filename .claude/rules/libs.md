---
paths:
  - "libs/**"
---

# libs

A lib change reaches every workspace that depends on it. Afterwards, run the root `yarn build:libs`, `yarn lint` and `yarn typecheck`, and the tests of each app that uses the lib (`git grep -l "@project-node/<lib>" -- 'apps/*/package.json'`).

## Config libs: `tsconfig`, `eslint-config`, `prettier-config`

- They have no build step: consumers read their files directly, so every file a consumer imports is listed in the package's `exports`.
- `createConfig()` stays free of type-aware rules, so linting stays fast.
- A `prettier-config` change reformats the whole repo. It goes in its own PR, with the reformat as a separate `style:` commit.

## `libs/zod`

- It holds schemas and helpers that more than one workspace uses, or that define a contract between apps. A schema used by one app only, such as the server's `envSchema`, stays in that app.
- Everything public is exported from `src/index.ts`.
- `zod` is its only runtime dependency. It re-exports `z`, so every workspace shares one Zod instance.
- A new or changed export gets a spec covering what it accepts, what it rejects, and the values it coerces or defaults. An existing export without a spec gets one the next time it changes.
- Changing what an export accepts or returns changes the contract: update its callers (`git grep -n <name> -- apps`) in the same change.
- A new lib that needs a build copies this one's setup: the `@project-node/tsconfig/library.json` preset, `exports` with `types` and `default`, and a `build` script that runs `clean` first. Add it to the `--include` lists of the root `lint` and `typecheck` scripts, and to the table in `CLAUDE.md`.
