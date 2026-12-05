---
paths:
  - "**/*.{ts,tsx,mts}"
  - "**/tsconfig*.json"
---

# TypeScript

- A workspace `tsconfig.json` extends a `@project-node/tsconfig` preset and sets only paths and the environment: `outDir`, `rootDir`, `include`, `exclude`, `types`. It never relaxes `strict` or any other check. A compiler option every workspace needs goes into the preset instead.
- In `apps/server` and `libs/zod` (`nodenext`), relative imports end in `.js` (`./notes.service.js`), even in `.ts` files. In `apps/web` (`bundler`), relative imports have no extension, and `@/` maps to the app root.
- Import types with `import type`. The one exception is a class injected through a constructor in `apps/server`, which stays a value import (see `server.md`).
- No `any`, and no `as any` or `as unknown as` in source files. For a value of unknown shape, take `unknown` and narrow it, or parse it with a schema. Test doubles may use `as unknown as T`. Check: `git grep -nE ':\s*any\b|as any\b|as unknown as' -- '*.ts' '*.tsx' ':!*.spec.ts' ':!*.e2e-spec.ts'` prints nothing.
- No non-null assertions (`value!`). Narrow with a check, or throw an error that says what was missing.
- When a Zod schema describes the data, take the type from it (`z.infer<typeof schema>`). Never declare the same shape again as an interface.
- No `@ts-ignore`. A `@ts-expect-error` carries its reason on the same line.
