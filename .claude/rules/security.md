# Security

- Real values live only in `.env` files, which are gitignored. `.env.example` files hold variable names and local-only defaults. Never commit a key, token, password or connection string for a shared environment. Check: `git diff --cached --name-only` lists no `.env` file.
- A required secret has no default in the env schema, so the app refuses to start without it.
- Never put a secret into a log message, an error message, a URL or a test fixture. The logger redacts structured fields by name (`redact` in `apps/server/src/main.ts`), never text inside a message string.
- Validate every external input at the boundary with a schema: body, params, query, headers, webhook payloads and env vars. Use `z.object` to strip unknown keys, or `z.strictObject` to reject them, so a client can't set fields such as `role` or `ownerId`.
- A client never sees a stack trace, a SQL error or an upstream error message. Unexpected errors answer a generic 500 and are logged with the request id.
- CORS allows an explicit list of origins (`CORS_ORIGINS`). Never `origin: true`, and never `*` with credentials.
- Local services in `infra/compose.yaml` bind to `127.0.0.1`. Their default credentials are for local use only.
