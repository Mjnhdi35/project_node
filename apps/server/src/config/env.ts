import { existsSync } from 'node:fs';
import { csvList, flag, nodeEnv, port, z } from '@project-node/zod';

export const envSchema = z.object({
  NODE_ENV: nodeEnv,
  PORT: port(3000),
  HOST: z.string().default('0.0.0.0'),
  CORS_ORIGINS: csvList('http://localhost:3001'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  SWAGGER_ENABLED: flag(true),
  THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
  THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
  // Required secret: no default, so the app refuses to start without it.
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export type Env = z.infer<typeof envSchema>;

/**
 * The database URL for code that runs outside Nest (the TypeORM CLI): loads `.env`
 * from the working directory when it exists, then validates with the app's schema.
 */
export function readDatabaseUrl(): string {
  if (existsSync('.env')) process.loadEnvFile('.env');
  return envSchema
    .pick({ DATABASE_URL: true })
    .parse({ DATABASE_URL: process.env.DATABASE_URL }).DATABASE_URL;
}
