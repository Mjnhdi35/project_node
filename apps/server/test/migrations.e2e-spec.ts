import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { databaseOptions } from './../src/database/database.options.js';

/**
 * Runs the committed migrations on a throwaway database created on the same
 * server as DATABASE_URL, so the developer database is never touched.
 */
describe('Migrations (e2e)', () => {
  const baseUrl = process.env.DATABASE_URL ?? '';
  const name = `migrations_test_${randomUUID().replaceAll('-', '')}`;
  const testUrl = new URL(baseUrl);
  testUrl.pathname = `/${name}`;

  let admin: DataSource;
  let db: DataSource;

  beforeAll(async () => {
    admin = await new DataSource({
      type: 'postgres',
      url: baseUrl,
    }).initialize();
    await admin.query(`CREATE DATABASE "${name}"`);
    db = await new DataSource(databaseOptions(testUrl.toString())).initialize();
  });

  afterAll(async () => {
    await db?.destroy();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}"`);
    await admin?.destroy();
  });

  const columns = () =>
    db.query<
      {
        column_name: string;
        data_type: string;
        is_nullable: string;
        column_default: string | null;
        character_maximum_length: number | null;
      }[]
    >(
      `SELECT column_name, data_type, is_nullable, column_default, character_maximum_length
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'users'
        ORDER BY ordinal_position`,
    );

  it('creates the users table and records the migration', async () => {
    const applied = await db.runMigrations();
    expect(applied.map((m) => m.name)).toEqual(['CreateUsers1796526521675']);

    expect(await columns()).toEqual([
      {
        column_name: 'id',
        data_type: 'uuid',
        is_nullable: 'NO',
        column_default: 'gen_random_uuid()',
        character_maximum_length: null,
      },
      {
        column_name: 'email',
        data_type: 'character varying',
        is_nullable: 'NO',
        column_default: null,
        character_maximum_length: 320,
      },
      {
        column_name: 'created_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
        column_default: 'now()',
        character_maximum_length: null,
      },
      {
        column_name: 'updated_at',
        data_type: 'timestamp with time zone',
        is_nullable: 'NO',
        column_default: 'now()',
        character_maximum_length: null,
      },
    ]);

    const constraints = await db.query<
      { constraint_type: string; column_name: string }[]
    >(
      `SELECT tc.constraint_type, kcu.column_name
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON tc.constraint_name = kcu.constraint_name
        WHERE tc.table_name = 'users'
        ORDER BY tc.constraint_type`,
    );
    expect(constraints).toEqual([
      { constraint_type: 'PRIMARY KEY', column_name: 'id' },
      { constraint_type: 'UNIQUE', column_name: 'email' },
    ]);

    const recorded = await db.query<{ name: string }[]>(
      'SELECT name FROM migrations',
    );
    expect(recorded).toEqual([{ name: 'CreateUsers1796526521675' }]);
    expect(await db.showMigrations()).toBe(false);
  });

  it('leaves no difference between the entities and the migrated schema', async () => {
    // What `migration:generate` would write: empty when the migrations cover every entity.
    const pending = await db.driver.createSchemaBuilder().log();
    expect(pending.upQueries.map((q) => q.query)).toEqual([]);
  });

  it('drops the users table on revert', async () => {
    await db.undoLastMigration();
    expect(await columns()).toEqual([]);
    expect(await db.query('SELECT name FROM migrations')).toEqual([]);
  });
});
