import {
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { timestamp, uuid, sqlServer } from '../database/dialect';
import type { User } from './user.entity';
export abstract class Mapping {
  @CreateDateColumn({
    name: 'created_at',
    type: timestamp,
    default: () => (sqlServer ? 'sysutcdatetime()' : 'now()'),
  })
  createdAt!: Date;
  @Column({ name: 'created_by', type: uuid, nullable: true }) createdBy?: string;
  @ManyToOne('User', { nullable: true }) @JoinColumn({ name: 'created_by' }) creator?: User;
}
export abstract class Base {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @CreateDateColumn({
    name: 'created_at',
    type: timestamp,
    default: () => (sqlServer ? 'sysutcdatetime()' : 'now()'),
  })
  createdAt!: Date;
  @UpdateDateColumn({
    name: 'updated_at',
    type: timestamp,
    default: () => (sqlServer ? 'sysutcdatetime()' : 'now()'),
  })
  updatedAt!: Date;
}
export abstract class Managed extends Base {
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @DeleteDateColumn({ name: 'deleted_at', type: timestamp }) deletedAt!: Date | null;
  @Column({ name: 'created_by', type: uuid, nullable: true }) createdBy?: string;
  @ManyToOne('User', { nullable: true }) @JoinColumn({ name: 'created_by' }) creator?: User;
  @Column({ name: 'updated_by', type: uuid, nullable: true }) updatedBy?: string;
  @ManyToOne('User', { nullable: true }) @JoinColumn({ name: 'updated_by' }) updater?: User;
}
