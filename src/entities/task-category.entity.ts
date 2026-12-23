import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { User } from './user.entity';
import { Managed, Mapping } from './base.entity';
import { sqlServer, uuid } from '../database/dialect';
import { Project } from './project.entity';
import type { ActionTrackerItem } from './action-tracker.entity';

@Entity('task_categories')
@Unique('task_category_project_key', ['id', 'projectId'])
@Index('task_category_name', ['projectId', 'normalizedName'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
@Index('task_category_active', ['projectId', 'isActive'])
export class TaskCategory extends Managed {
  @Column({ name: 'project_id', type: uuid }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
  @OneToMany('ActionTrackerItem', 'taskCategory') actions?: ActionTrackerItem[];
  @Column({ length: 100 }) name!: string;
  @Column({
    name: 'normalized_name',
    length: 300,
    ...(sqlServer ? { collation: 'Latin1_General_100_BIN2' } : {}),
  })
  normalizedName!: string;
  @Column({ name: 'deleted_by', type: uuid, nullable: true }) deletedBy?: string;
  @ManyToOne('User') @JoinColumn({ name: 'deleted_by' }) deleter?: User;
}
@Entity('task_category_events')
@Index('task_category_history', ['categoryId', 'createdAt'])
export class TaskCategoryEvent extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'category_id', type: uuid }) categoryId!: string;
  @ManyToOne(() => TaskCategory, { nullable: false })
  @JoinColumn({ name: 'category_id' })
  category!: TaskCategory;
  @Column({ name: 'company_id', type: uuid }) companyId!: string;
  @ManyToOne('Company', { nullable: false })
  @JoinColumn({ name: 'company_id' })
  company?: import('./company.entity').Company;
  @Column({ name: 'project_id', type: uuid }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project?: Project;
  @Column({ name: 'event_type', length: 32 }) eventType!: string;
  @Column({ name: 'old_name', length: 100, type: String, nullable: true }) oldName?: string;
  @Column({ name: 'new_name', length: 100, type: String, nullable: true }) newName?: string;
}
