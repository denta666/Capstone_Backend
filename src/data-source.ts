// Dipakai oleh CLI TypeORM (migration:generate / migration:run).
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { buildDbOptions } from './config/database.config';

export default new DataSource(buildDbOptions(process.env));
