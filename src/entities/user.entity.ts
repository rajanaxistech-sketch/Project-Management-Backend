import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Base } from './base.entity';
import { Role } from './role.entity';
@Entity('users')
export class User extends Base {
  @Column() name!: string;
  @Column({ unique: true }) email!: string;
  @Column({ select: false }) password!: string;
  @Index() @ManyToOne(() => Role, { nullable: false }) @JoinColumn({ name: 'role_id' }) role!: Role;
  @Column({ name: 'is_active', default: true }) isActive!: boolean;
  @Column({ name: 'token_version', default: 0, select: false }) tokenVersion!: number;
  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true }) lastLoginAt!: Date | null;
}
