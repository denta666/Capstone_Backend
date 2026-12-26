import { join } from 'path';
import { DataSourceOptions } from 'typeorm';
import * as entities from '../entities';

export function buildDbOptions(env: NodeJS.ProcessEnv): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST ?? 'localhost',
    port: Number(env.DB_PORT ?? 5432),
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    entities: Object.values(entities).filter((e) => typeof e === 'function'),
    migrations: [join(__dirname, '..', 'migrations', '*.{ts,js}')],
    migrationsRun: false, // dijalankan eksplisit di main.ts / seed.ts
    synchronize: false,
    installExtensions: false, // gen_random_uuid() bawaan PostgreSQL 13+, tanpa extension
    uuidExtension: 'pgcrypto',
    ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  };
}
