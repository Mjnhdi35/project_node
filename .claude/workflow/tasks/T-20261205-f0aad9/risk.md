# Risk assessment — T-20261205-f0aad9: Add GET /api/version endpoint

## Risk level

low

## Risks

- `package.json` missing from a deploy artifact | low | server does not start | AC-4 makes it fail loudly at startup; the unknown about `nest deploy` is listed in the investigation
- `src`/`dist` depth changes later and the path points elsewhere | low | wrong file read | the name check (`@project-node/server`) rejects any other file
- Public version helps fingerprinting | medium | low | accepted: the endpoint is intentionally public, under the normal rate limit

## Security review

not required: the write set touches no security-relevant path (`config.json` securityPaths); the route is read-only, takes no input, and returns one public string.

## Rollback

Revert the squash commit. The route is new, so no consumer breaks, and there is no data or config to undo.
