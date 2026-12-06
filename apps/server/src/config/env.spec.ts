import { envSchema } from './env.js';

const valid = {
  NODE_ENV: 'test',
  PORT: '3000',
  HOST: '127.0.0.1',
  CORS_ORIGINS: 'http://localhost:3001',
  TRUST_PROXY: '0',
  SWAGGER_ENABLED: 'true',
  THROTTLE_TTL_MS: '60000',
  THROTTLE_LIMIT: '100',
  DATABASE_URL: 'postgres://user:pass@127.0.0.1:5432/db',
};

describe('envSchema defaults', () => {
  it('requires every variable', () => {
    const result = envSchema.safeParse({});
    expect(result.success).toBe(false);
    expect(
      result.error?.issues.map((issue) => issue.path.join('.')).sort(),
    ).toEqual(Object.keys(envSchema.shape).sort());
  });
});

describe('envSchema DATABASE_URL', () => {
  it('fails when DATABASE_URL is missing', () => {
    const result = envSchema.safeParse({ ...valid, DATABASE_URL: undefined });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual([
      'DATABASE_URL',
    ]);
  });

  it.each([
    'mysql://user:pass@127.0.0.1:3306/db',
    'http://127.0.0.1:5432/db',
    'not a url',
  ])('rejects %s', (value) => {
    expect(envSchema.safeParse({ ...valid, DATABASE_URL: value }).success).toBe(
      false,
    );
  });

  it.each([
    'postgres://user:pass@127.0.0.1:5432/db',
    'postgresql://user:pass@db.internal:5432/db?sslmode=require',
  ])('accepts %s unchanged', (value) => {
    expect(
      envSchema.parse({ ...valid, DATABASE_URL: value }).DATABASE_URL,
    ).toBe(value);
  });
});
