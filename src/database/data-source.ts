import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { db } from '../config/env';
import { Role } from '../entities/role.entity';
import { User } from '../entities/user.entity';
import { Setting } from '../entities/setting.entity';
import { PasswordReset } from '../entities/password-reset.entity';
export const source = new DataSource({
  type: 'postgres',
  host: db.DB_HOST,
  port: db.DB_PORT,
  username: db.DB_USERNAME,
  password: db.DB_PASSWORD,
  database: db.DB_NAME,
  ssl: db.DB_SSL ? { rejectUnauthorized: true } : false,
  connectTimeoutMS: 8000,
  uuidExtension: 'pgcrypto',
  installExtensions: false,
  entities: [User, Role, Setting, PasswordReset],
  migrations: [
    __dirname.replaceAll('\\', '/') + '/migrations/*.' + (__filename.endsWith('.ts') ? 'ts' : 'js'),
  ],
  synchronize: false,
  migrationsRun: false,
  dropSchema: false,
});
