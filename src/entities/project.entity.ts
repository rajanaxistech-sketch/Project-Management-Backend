import { Entity, Column } from 'typeorm';
import { Managed } from './base.entity';
@Entity('projects')
export class Project extends Managed {
  @Column({ unique: true, length: 80 }) key!: string;
  @Column({ unique: true, length: 100 }) name!: string;
}
