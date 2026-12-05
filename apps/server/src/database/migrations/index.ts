import type { MigrationInterface } from 'typeorm';
import { CreateUsers1796463555933 } from './1796463555933-CreateUsers.js';

/**
 * Every migration, oldest first. A new one from `migration:generate` or
 * `migration:create` is added here by hand: the app and the CLI load this list,
 * not a glob, so it works on both the TypeScript sources and the build.
 */
export const migrations: Array<new () => MigrationInterface> = [
  CreateUsers1796463555933,
];
