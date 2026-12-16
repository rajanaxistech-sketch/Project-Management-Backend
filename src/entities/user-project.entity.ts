import { Entity, PrimaryColumn, Index, ManyToOne, JoinColumn } from 'typeorm';
import { Mapping } from './base.entity';
import { uuid } from '../database/dialect';
import { User } from './user.entity';
import { Project } from './project.entity';
@Entity('user_projects')
export class UserProject extends Mapping {
  @PrimaryColumn({ name: 'user_id', type: uuid }) userId!: string;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'user_id' }) user!: User;
  @Index() @PrimaryColumn({ name: 'project_id', type: uuid }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
}
