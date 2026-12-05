import { z } from 'zod';

/** A TCP port, coerced from a string; `fallback` when unset. */
export const port = (fallback: number) =>
  z.coerce.number().int().min(1).max(65_535).default(fallback);

/** A comma-separated variable parsed into a trimmed list without empty items. */
export const csvList = (fallback = '') =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );

/** A boolean variable: "true"/"false", "1"/"0", "yes"/"no", "on"/"off". */
export const flag = (fallback: boolean) => z.stringbool().default(fallback);

export const nodeEnv = z
  .enum(['development', 'test', 'production'])
  .default('development');
