import type { TaskCategory } from './task-category.entity';
import { OneToMany } from 'typeorm';
import { Company } from './company.entity';
import { Entity, Column, Index, ManyToOne, JoinColumn, Check } from 'typeorm';
import { Managed } from './base.entity';
import { sqlServer, timestamp, uuid } from '../database/dialect';
import type { User } from './user.entity';

@(sqlServer
  ? Index('project_normalized', ['companyId', 'name'], { unique: true })
  : Index('project_normalized', { synchronize: false }))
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
  @OneToMany('TaskCategory', 'project') taskCategories?: TaskCategory[];
  @Index() @Column({ type: uuid, name: 'company_id', nullable: false }) companyId!: string;
  @ManyToOne(() => Company, { nullable: false })
  @JoinColumn({ name: 'company_id' })
  company!: Company;

  @Column({ unique: true, length: 80 }) key!: string;
  @Column({
    length: 150,
    ...(sqlServer ? { collation: 'Latin1_General_100_CI_AS_SC' } : {}),
  })
  name!: string;
  @Column({ name: 'deleted_by', type: uuid, nullable: true }) deletedBy?: string;
  @ManyToOne('User', { nullable: true })
  @JoinColumn({ name: 'deleted_by', foreignKeyConstraintName: 'project_deleter' })
  deleter?: User;
  @Column({ name: 'task_categories_seeded_at', type: timestamp, nullable: true })
  taskCategoriesSeededAt?: Date | null;
}
