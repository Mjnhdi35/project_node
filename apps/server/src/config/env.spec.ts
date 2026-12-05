import { envSchema } from './env.js';

describe('envSchema DATABASE_URL', () => {
  it('fails when DATABASE_URL is missing', () => {
    const result = envSchema.safeParse({});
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
    expect(envSchema.safeParse({ DATABASE_URL: value }).success).toBe(false);
  });

  it.each([
    'postgres://user:pass@127.0.0.1:5432/db',
    'postgresql://user:pass@db.internal:5432/db?sslmode=require',
  ])('accepts %s unchanged', (value) => {
    expect(envSchema.parse({ DATABASE_URL: value }).DATABASE_URL).toBe(value);
  });
});
