# Dependencies and package manifests

- Add and remove packages with `yarn workspace @project-node/<name> add|remove <pkg>`, and never edit `yarn.lock` by hand. Check: `yarn install --immutable` succeeds on the committed tree.
- Every workspace uses the same TypeScript range, `~6.0.3`. `typescript-eslint` and `@nestjs/cli` don't support newer releases yet.
- `apps/server` sets `installConfig.hoistingLimits: "workspaces"`, so it sees only its own dependencies: declare every tool and package it imports or runs in its own `package.json`.
- Internal packages use `workspace:^`.
- Prettier lives only at the root: the `prettier` dependency, the `"prettier"` key and `.prettierignore`. No workspace declares any of these or a `format` script.
- Keep `nodeLinker: node-modules`, and leave install scripts disabled. A package that only works with its install script, or that ships an unsigned native binary, is not added.
- Before adding a dependency, check that a package already in the repo doesn't cover it. On the server, check for a first-party `@nestjs/*` package first (see `apps/server/AGENTS.md`).
- After adding a package, run `yarn npm audit --all --recursive --severity high`. Check that no advisory lists the new package under `Dependents`. Advisories that were already there before your change are reported to the user, not fixed in passing.
