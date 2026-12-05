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
});

export type Env = z.infer<typeof envSchema>;
