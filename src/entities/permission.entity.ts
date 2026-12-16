import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Base } from './base.entity';
import { MenuModule } from './module.entity';
@Entity('permissions')
@Index(['module', 'action'], { unique: true })
export class Permission extends Base {
  @Column({ unique: true, length: 180 }) key!: string;
  @Column({ length: 60 }) action!: string;
  @Column({ length: 100 }) label!: string;
  @Column({ name: 'sort_order', default: 0 }) sortOrder!: number;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @ManyToOne(() => MenuModule, { nullable: false })
  @JoinColumn({ name: 'module_id' })
  module!: MenuModule;
}
