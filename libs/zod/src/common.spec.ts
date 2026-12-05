import { email, id, paginated, paginationQuery } from './common.js';
import { z } from './index.js';

describe('common schemas', () => {
  it('coerces ids from strings and rejects non-positive ones', () => {
    expect(id.parse('42')).toBe(42);
    expect(id.safeParse('0').success).toBe(false);
    expect(id.safeParse('abc').success).toBe(false);
  });

  it('normalises emails before checking them', () => {
    expect(email.parse('  Alice@Example.COM ')).toBe('alice@example.com');
    expect(email.safeParse('not-an-email').success).toBe(false);
  });

  it('defaults and caps the page size', () => {
    expect(paginationQuery.parse({})).toEqual({ limit: 20 });
    expect(paginationQuery.parse({ cursor: '5', limit: '10' })).toEqual({
      cursor: 5,
      limit: 10,
    });
    expect(paginationQuery.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('builds a page schema around an item schema', () => {
    const page = paginated(z.object({ id }));
    expect(page.parse({ items: [{ id: '1' }], nextCursor: null })).toEqual({
      items: [{ id: 1 }],
      nextCursor: null,
    });
  });
});
