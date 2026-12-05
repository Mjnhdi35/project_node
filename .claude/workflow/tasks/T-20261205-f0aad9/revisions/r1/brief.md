# Task brief — T-20261205-f0aad9: Add GET /api/version endpoint

Type: feature

> Simulated task used to demonstrate the workflow. It stops at the approval stage, and no production file is changed.

## Request

Add a GET /api/version endpoint to the server that returns the app version from package.json.

## Goal

API clients can ask the server which version it runs, read from `apps/server/package.json`.

## Acceptance criteria

- AC-1: `GET /api/version` answers 200 with exactly `{ "version": <string> }`, equal to the `version` field of `apps/server/package.json`.
- AC-2: The route sits under the `api` prefix: `GET /version` answers 404 (no `exclude` entry added in `app.setup.ts`).
- AC-3: The built app (`node dist/main`) returns the same version, not only `nest start` or Vitest.
- AC-4: A missing or invalid `package.json` stops the server at startup with an error naming the file, never a 500 at request time.

## Scope

- In scope: a `version` feature folder in `apps/server/src`, registered in `AppModule`; unit and e2e tests.
- Out of scope (report only): the hard-coded Swagger `setVersion('1.0')` in `app.setup.ts`; version bumping; build metadata; a shared schema in `libs/zod` (only one workspace uses it).
- Workspaces: `apps/server` only.

## Size

M: one workspace, but a new endpoint and module.

## Open questions

none. Assumptions: the version is the server package's, the route is public and rate-limited like the rest of `/api`.
