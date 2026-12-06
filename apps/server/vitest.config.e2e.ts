import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // The env schema has no defaults, so every variable is set here.
    // The e2e tests need the local Docker Postgres (`yarn infra:up` from the repo root).
    env: {
      NODE_ENV: 'test',
      PORT: '3000',
      HOST: '127.0.0.1',
      CORS_ORIGINS: 'http://localhost:3001',
      TRUST_PROXY: '0',
      SWAGGER_ENABLED: 'true',
      THROTTLE_TTL_MS: '60000',
      THROTTLE_LIMIT: '100',
      DATABASE_URL:
        process.env.DATABASE_URL ??
        'postgres://postgres:postgres@127.0.0.1:5432/project_node',
    },
  },
});
