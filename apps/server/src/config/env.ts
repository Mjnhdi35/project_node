import { existsSync } from 'node:fs';
import { csvList, flag, nodeEnv, port, z } from '@project-node/zod';

// No variable has a default: the app refuses to start until `.env` (or the shell) sets each one.
export const envSchema = z.object({
  NODE_ENV: nodeEnv,
  PORT: port(),
  HOST: z.string(),
  CORS_ORIGINS: csvList(),
  TRUST_PROXY: z.coerce.number().int().min(0),
  SWAGGER_ENABLED: flag(),
  THROTTLE_TTL_MS: z.coerce.number().int().positive(),
  THROTTLE_LIMIT: z.coerce.number().int().positive(),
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
