import { User } from '../users/user.entity.js';
import { databaseOptions } from './database.options.js';
import { migrations } from './migrations/index.js';

describe('databaseOptions', () => {
  const url = 'postgres://user:pass@127.0.0.1:5432/db';

  it('connects to Postgres at the given URL', () => {
    expect(databaseOptions(url)).toMatchObject({ type: 'postgres', url });
  });

  it('never synchronizes the schema or runs migrations on startup', () => {
    const options = databaseOptions(url);
    expect(options.synchronize).toBe(false);
    expect(options.migrationsRun).toBe(false);
  });

  it('lists the entities and the committed migrations', () => {
    const options = databaseOptions(url);
    expect(options.entities).toEqual([User]);
    expect(options.migrations).toEqual(migrations);
    expect(migrations.length).toBeGreaterThan(0);
  });
});
