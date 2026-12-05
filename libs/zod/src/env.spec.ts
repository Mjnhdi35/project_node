import { csvList, flag, port } from './env.js';

describe('env helpers', () => {
  it('parses comma-separated lists', () => {
    expect(csvList().parse(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
    expect(csvList('x,y').parse(undefined)).toEqual(['x', 'y']);
  });

  it('parses ports with a fallback', () => {
    expect(port(3000).parse(undefined)).toBe(3000);
    expect(port(3000).parse('8080')).toBe(8080);
    expect(port(3000).safeParse('70000').success).toBe(false);
  });

  it('parses boolean flags', () => {
    expect(flag(true).parse(undefined)).toBe(true);
    expect(flag(true).parse('false')).toBe(false);
    expect(flag(false).parse('1')).toBe(true);
  });
});
