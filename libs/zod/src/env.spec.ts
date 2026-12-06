import { csvList, flag, nodeEnv, port } from './env.js';

describe('env helpers', () => {
  it('parses comma-separated lists', () => {
    expect(csvList().parse(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
  });

  it('parses ports', () => {
    expect(port().parse('8080')).toBe(8080);
    expect(port().safeParse('70000').success).toBe(false);
  });

  it('parses boolean flags', () => {
    expect(flag().parse('false')).toBe(false);
    expect(flag().parse('1')).toBe(true);
  });

  it('has no fallback when a variable is unset', () => {
    for (const schema of [port(), csvList(), flag(), nodeEnv]) {
      expect(schema.safeParse(undefined).success).toBe(false);
    }
  });
});
