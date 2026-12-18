import {
  Entity,
  Unique,
  Index,
  Column,
  ManyToOne,
  JoinColumn,
  PrimaryColumn,
  Check,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Managed, Mapping } from './base.entity';
import { sqlServer, uuid, timestamp } from '../database/dialect';
import { Project } from './project.entity';
import { User } from './user.entity';

abstract class Recoverable extends Managed {
  @Column({ type: uuid, name: 'deleted_by', nullable: true }) deletedBy?: string;
  @ManyToOne(() => User) @JoinColumn({ name: 'deleted_by' }) deleter?: User;
}
@Entity('password_categories')
@Index(['isActive', 'deletedAt'])
@Unique('category_project_identity', ['id', 'projectId'])
@Index('category_active', ['projectId', 'isActive'])
@Index('category_deleted', ['projectId', 'deletedAt'])
@(sqlServer
  ? Index('category_project_name', ['projectId', 'name'], { unique: true })
  : Index('category_project_name', { synchronize: false }))
@Check(
  'category_spaces',
  sqlServer
    ? "DATALENGTH(name)=DATALENGTH(TRIM(name)) AND name NOT LIKE '%  %'"
    : "name=btrim(name) AND name NOT LIKE '%  %'",
)
export class PasswordCategory extends Recoverable {
  @Column({
    length: 150,
    ...(sqlServer ? { collation: 'Latin1_General_100_CI_AS_SC' } : {}),
  })
  name!: string;
  @Index('category_project') @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id', foreignKeyConstraintName: 'category_project_fk' })
  project!: Project;
  @Column({ type: String, length: 2048, nullable: true }) link!: string | null;
  @Index({ unique: true, where: 'seed_key IS NOT NULL' })
  @Column({ length: 30, name: 'seed_key', nullable: true })
  seedKey?: string;
}

@Entity('project_passwords')
@Index('password_identity', ['projectId', 'categoryId', 'username'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
@Index(['projectId', 'isActive', 'deletedAt'])
export class ProjectPassword extends Recoverable {
  @Index() @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
  @Index() @Column({ type: uuid, name: 'category_id' }) categoryId!: string;
  @ManyToOne(() => PasswordCategory, { nullable: false })
  @JoinColumn([
    {
      name: 'project_id',
      referencedColumnName: 'projectId',
      foreignKeyConstraintName: 'password_project_category_fk',
    },
    { name: 'category_id', referencedColumnName: 'id' },
  ])
  category!: PasswordCategory;
  @Index()
  @Column({ length: 255, collation: sqlServer ? 'Latin1_General_100_BIN2' : 'C' })
  username!: string;
  @Column({ name: 'access_as', length: 100, type: String, nullable: true }) accessAs!:
    string | null;
  @Column({
    type: sqlServer ? 'nvarchar' : 'text',
    ...(sqlServer ? { length: 'MAX' } : {}),
    select: false,
    name: 'encrypted_password',
  })
  encryptedPassword!: string;
  @Column({ name: 'password_iv', select: false, length: 16 }) passwordIv!: string;
  @Column({ name: 'password_auth_tag', select: false, length: 24 }) passwordAuthTag!: string;
  @Column({ name: 'key_version', select: false, length: 12 }) keyVersion!: string;
  @Column({ type: timestamp, name: 'password_updated_at' }) passwordUpdatedAt!: Date;
  @Column({ name: 'two_factor_status', default: 'UNKNOWN', length: 10 }) twoFactorStatus!: string;
  @Column({ type: String, length: 2000, nullable: true }) comments!: string | null;
  @Index() declare isActive: boolean;
  @Index() declare deletedAt: Date | null;
}

@Entity('password_recipients')
@Check(
  'recipient_identity',
  '(user_id IS NULL AND external_name IS NOT NULL) OR (user_id IS NOT NULL AND external_name IS NULL)',
)
@Index(['passwordId', 'recipientType', 'userId'], { unique: true, where: 'user_id IS NOT NULL' })
@Index(['passwordId', 'recipientType', 'externalName'], {
  unique: true,
  where: 'external_name IS NOT NULL',
})
export class PasswordRecipient extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'password_id' }) passwordId!: string;
  @ManyToOne(() => ProjectPassword, { nullable: false })
  @JoinColumn({ name: 'password_id' })
  credential!: ProjectPassword;
  @Column({ type: uuid, name: 'user_id', nullable: true }) userId?: string;
  @ManyToOne(() => User) @JoinColumn({ name: 'user_id' }) user?: User;
  @Column({ length: 150, name: 'external_name', nullable: true }) externalName?: string;
  @Column({ name: 'recipient_type', length: 20 }) recipientType!: string;
}

@Entity('password_audit_logs')
@Index(['projectId', 'createdAt'])
@Index(['passwordId', 'createdAt'])
export class PasswordAudit extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'project_id', nullable: true }) projectId?: string;
  @ManyToOne(() => Project) @JoinColumn({ name: 'project_id' }) project?: Project;
  @Column({ type: uuid, name: 'password_id', nullable: true }) passwordId?: string;
  @ManyToOne(() => ProjectPassword)
  @JoinColumn({ name: 'password_id' })
  credential?: ProjectPassword;
  @Column({ type: uuid, name: 'category_id', nullable: true }) categoryId?: string;
  @ManyToOne(() => PasswordCategory)
  @JoinColumn({ name: 'category_id' })
  category?: PasswordCategory;
  @Column({ type: uuid, name: 'legacy_category_id', nullable: true }) legacyCategoryId?: string;
  @Column({ length: 255, name: 'previous_hostname', nullable: true }) previousHostname?: string;
  @Column({ length: 255, name: 'new_hostname', nullable: true }) newHostname?: string;
  @Column({ length: 50 }) action!: string;
  @Column({ type: 'simple-json', name: 'changed_fields' }) changedFields!: string[];
  @Column({ type: 'simple-json', nullable: true }) counts?: Record<string, number>;
}

// Retain prior IV reservations even after a password is replaced.
@Entity('password_nonces')
export class PasswordNonce {
  @PrimaryColumn({ length: 64 }) fingerprint!: string;
  @PrimaryColumn({ length: 24 }) nonce!: string;
}
