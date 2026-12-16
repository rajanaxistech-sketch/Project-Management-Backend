import { Entity, Column, Index } from 'typeorm';
import { Managed } from './base.entity';
@Entity('roles')
@Index(['isActive', 'createdAt', 'id'], { where: 'deleted_at IS NULL' })
export class Role extends Managed {
  @Column({ length: 100, unique: true }) name!: string;
  @Column({ length: 500, default: '' }) description!: string;
  @Column({ name: 'is_system_role', default: false }) isSystemRole!: boolean;
  @Index({ unique: true, where: 'system_key IS NOT NULL' })
  @Column({ name: 'system_key', length: 50, nullable: true })
  systemKey?: string;
  @Index({ unique: true, where: 'seed_key IS NOT NULL' })
  @Column({ name: 'seed_key', length: 50, nullable: true })
  seedKey?: string;
}
