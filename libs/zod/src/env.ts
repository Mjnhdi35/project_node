import { z } from 'zod';

/** A TCP port, coerced from a string. */
export const port = () => z.coerce.number().int().min(1).max(65_535);

/** A comma-separated variable parsed into a trimmed list without empty items. */
export const csvList = () =>
  z.string().transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

/** A boolean variable: "true"/"false", "1"/"0", "yes"/"no", "on"/"off". */
export const flag = () => z.stringbool();

export const nodeEnv = z.enum(['development', 'test', 'production']);
