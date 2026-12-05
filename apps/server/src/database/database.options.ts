import type { DataSourceOptions } from 'typeorm';
import { User } from '../users/user.entity.js';
import { migrations } from './migrations/index.js';

/** Connection options shared by the Nest app and the TypeORM CLI (data-source.ts). */
export function databaseOptions(url: string) {
  return {
    type: 'postgres',
    url,
    entities: [User],
    migrations,
    // gen_random_uuid() is built into Postgres 13+, so no extension is created.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    // The schema changes only through migrations, run as an explicit step.
    synchronize: false,
    migrationsRun: false,
  } satisfies DataSourceOptions;
}
