# Architecture

- Dependencies point one way: `apps/*` → `libs/*`. A lib never imports an app, and an app never imports another app. Check: `git grep -nE "from '(\.\./)+(apps|libs)/" -- apps libs` prints nothing.
- Code reaches another workspace only through its package name (`@project-node/zod`). The package's `exports` map rejects deep imports such as `@project-node/zod/src/...`.
- Code moves into a lib only when a second workspace uses it, or when it is a contract both apps must agree on (request and response schemas). Until then it stays in its app.
- Behaviour shared by every workspace (lint rules, compiler options, Prettier options) changes in `libs/eslint-config`, `libs/tsconfig` or `libs/prettier-config`, never in one app's config. A workspace's `eslint.config.*` is one `createConfig(...)` call, and its `tsconfig.json` extends a `@project-node/tsconfig` preset.
- `libs/zod` is consumed from its build output. After changing it, run `yarn build:libs` before building, testing or running an app: Yarn runs no install scripts here, and app watchers don't watch libs.
- An endpoint never returns a database row or ORM entity. It maps to a response type, so a new column (a password hash, an internal flag) is never exposed by accident.
