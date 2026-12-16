import { Entity, Column, Index, ManyToOne, JoinColumn, Check } from 'typeorm';
import { Managed } from './base.entity';
import { sqlServer, uuid } from '../database/dialect';
import type { User } from './user.entity';

@Entity('projects')
@Index('project_active', ['isActive'])
@Index('project_deleted', ['deletedAt'])
@Check(
  'project_spaces',
  sqlServer
    ? "DATALENGTH(name)=DATALENGTH(TRIM(name)) AND name NOT LIKE '%  %'"
    : "name = btrim(name) AND name NOT LIKE '%  %'",
)
export class Project extends Managed {
  @Column({ unique: true, length: 80 }) key!: string;
  @Column({
    unique: true,
    length: 150,
    ...(sqlServer ? { collation: 'Latin1_General_100_CI_AS_SC' } : {}),
  })
  name!: string;
  @Column({ name: 'deleted_by', type: uuid, nullable: true }) deletedBy?: string;
  @ManyToOne('User', { nullable: true })
  @JoinColumn({ name: 'deleted_by', foreignKeyConstraintName: 'project_deleter' })
  deleter?: User;
}
