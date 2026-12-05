---
paths:
  - "apps/web/**"
---

# apps/web

- Next.js 16 changed APIs and conventions that most training data still describes the old way. Before writing Next code, read the guide for that feature in `node_modules/next/dist/docs/`, the only place under `node_modules` you may read.
- Routes are folders under `app/` with `page.tsx` and `layout.tsx` (App Router). Components are Server Components by default. Add `'use client'` only to a component that needs state, effects or browser APIs, as deep in the tree as possible.
- Run the web app locally on port 3001: `yarn workspace @project-node/web dev -p 3001`. The server uses 3000, and its CORS default allows 3001.
- Variables prefixed `NEXT_PUBLIC_` are sent to every browser. Anything private uses an unprefixed variable, read only in server code.
- Style with Tailwind 4 utility classes. Theme tokens live in the `@theme` block of `app/globals.css`; there is no `tailwind.config`.
- Typecheck with `yarn workspace @project-node/web typecheck`. Plain `tsc` misses Next's generated global types such as `LayoutProps`.
- There is no test runner here yet. Don't add one as part of another task; suggest it to the user instead.
- Before using `@project-node/zod`, add `"@project-node/zod": "workspace:^"` and run `yarn build:libs`.
