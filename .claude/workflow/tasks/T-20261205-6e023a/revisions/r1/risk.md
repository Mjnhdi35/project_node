# Risk assessment — T-20261205-6e023a: Add TypeORM with Postgres connection and migrations to server

## Risk level

medium

## Risks

- The app no longer starts without `DATABASE_URL`; existing local `apps/server/.env` files lack it | high | dev can't start the server until they add it | documented in `.env.example`, README and the final report; the error names the variable.
- Server e2e tests now need the Docker Postgres up | high | `test:e2e` fails when it is down | README and CLAUDE.md say to run `yarn infra:up`; limited connection retries so a failure is fast.
- `DATABASE_URL` contains a password and could leak in logs or errors | low | credential exposure | never logged by our code; TypeORM connection errors are logged by Nest at startup, not sent to clients; `HttpErrorFilter` keeps 500s generic.
- New dependencies bring advisories or install scripts | low | supply chain | `yarn npm audit --all --recursive --severity high` after adding; `pg`/`typeorm` need no install scripts.
- A generated migration does something unintended | low | schema drift | migration SQL read before commit; covered by the migrations e2e test.
- `/ready` now returns 503 when the database is down | medium | a load balancer takes the instance out | intended readiness behaviour; `/health` (liveness) is unchanged.

## Security review

required — the write set touches `apps/server/package.json`, `yarn.lock`, `apps/server/src/config/env.ts` and `apps/server/.env.example` (security paths), and adds a credential-bearing env var.

## Rollback

Revert the PR. On a database where the migration ran, run `yarn workspace @project-node/server migration:revert` first to drop the empty `users` table; the leftover `migrations` table is harmless. No other data or public contract is lost: `/ready` returns to its previous body.
