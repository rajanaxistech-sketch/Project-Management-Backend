import type { DataScope } from '../constants/permissions';
import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Base } from './base.entity';
@Entity('modules')
export class MenuModule extends Base {
  @Column({ unique: true, length: 120 }) key!: string;
  @Column({ length: 100 }) label!: string;
  @Column({ name: 'sort_order', default: 0 }) sortOrder!: number;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @Column({ name: 'route_path', length: 180, nullable: true }) routePath?: string;
  @Column({ length: 60, nullable: true }) icon?: string;
  @Column({ name: 'data_scope', type: String, length: 10, nullable: true }) dataScope?: DataScope;
  @Index()
  @ManyToOne(() => MenuModule, { nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent?: MenuModule;
}
