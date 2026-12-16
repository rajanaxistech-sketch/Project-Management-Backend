import { timestamp } from '../database/dialect';
import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Base } from './base.entity';
import { User } from './user.entity';
@Entity('password_resets')
export class PasswordReset extends Base {
  @Index()
  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
  @Column({ name: 'token_hash', unique: true, length: 64 }) tokenHash!: string;
  @Column({ name: 'expires_at', type: timestamp }) expiresAt!: Date;
  @Column({ name: 'used_at', type: timestamp, nullable: true }) usedAt!: Date | null;
}
