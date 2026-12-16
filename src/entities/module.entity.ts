import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Base } from './base.entity';
@Entity('modules')
export class MenuModule extends Base {
  @Column({ unique: true, length: 120 }) key!: string;
  @Column({ length: 100 }) label!: string;
  @Column({ name: 'sort_order', default: 0 }) sortOrder!: number;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @Index()
  @ManyToOne(() => MenuModule, { nullable: true })
  @JoinColumn({ name: 'parent_id' })
  parent?: MenuModule;
}
