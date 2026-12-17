import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { db, local } from '../config/env';
import { Role } from '../entities/role.entity';
import { User } from '../entities/user.entity';
import { Setting } from '../entities/setting.entity';
import { PasswordReset } from '../entities/password-reset.entity';
import { MenuModule } from '../entities/module.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { Project } from '../entities/project.entity';
import { UserProject } from '../entities/user-project.entity';
import * as passwordEntities from '../entities/password.entity';
import { ContentCalendar } from '../entities/content-calendar.entity';
import * as documents from '../entities/document.entity';
import * as tracker from '../entities/action-tracker.entity';
export const source = new DataSource({
  ...(local
    ? {
        type: 'mssql' as const,
        connectionTimeout: 8000,
        options: {
          encrypt: local.LOCAL_DB_ENCRYPT,
          trustServerCertificate: local.LOCAL_DB_TRUST_SERVER_CERTIFICATE,
          useUTC: true,
          lowerCaseGuids: true,
        },
      }
    : {
        type: 'postgres' as const,
        ssl: db.DB_SSL ? { rejectUnauthorized: true } : false,
        connectTimeoutMS: 8000,
        uuidExtension: 'pgcrypto' as const,
        installExtensions: false,
      }),
  host: db.DB_HOST,
  port: db.DB_PORT,
  username: db.DB_USERNAME,
  password: db.DB_PASSWORD,
  database: db.DB_NAME,
  entities: [
    ...Object.values(documents),
    ...Object.values(tracker),
    ContentCalendar,
    ...Object.values(passwordEntities),
    MenuModule,
    Permission,
    RolePermission,
    Project,
    UserProject,
    User,
    Role,
    Setting,
    PasswordReset,
  ],
  migrations: [
    __dirname.replaceAll('\\', '/') +
      (local ? '/migrations/mssql/*.' : '/migrations/*.') +
      (__filename.endsWith('.ts') ? 'ts' : 'js'),
  ],
  synchronize: false,
  migrationsRun: false,
  dropSchema: false,
});
