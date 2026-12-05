import { z } from 'zod';

/** A positive integer id; coerces path and query strings ("42" → 42). */
export const id = z.coerce.number().int().positive();

/** A UUID string. */
export const uuid = z.uuid();

/** An email address, trimmed and lowercased before it is checked. */
export const email = z.string().trim().toLowerCase().pipe(z.email());

/** A required, trimmed, non-empty string of at most `max` characters. */
export const nonEmptyString = (max = 255) => z.string().trim().min(1).max(max);

/** Cursor pagination query: `?cursor=<last id>&limit=<1..100>`. */
export const paginationQuery = z.object({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuery>;

/** A page of `item`s plus the cursor of the next page (null on the last one). */
export const paginated = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), nextCursor: id.nullable() });
export type Paginated<T> = { items: T[]; nextCursor: number | null };
