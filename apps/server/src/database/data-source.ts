import { DataSource } from 'typeorm';
import { readDatabaseUrl } from '../config/env.js';
import { databaseOptions } from './database.options.js';

// Entry point of the TypeORM CLI (see the migration:* scripts). Not imported by the app.
export default new DataSource(databaseOptions(readDatabaseUrl()));
