import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Mapping } from './base.entity';
import { uuid, timestamp } from '../database/dialect';
@Entity('company_assignment_history')
export class CompanyAssignment extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'user_id' }) userId!: string;
  @Column({ type: uuid, name: 'previous_id', nullable: true }) previousId!: string | null;
  @Column({ type: uuid, name: 'company_id', nullable: true }) companyId!: string | null;
}
@Entity('password_access_grants')
@Index('grant_active', ['passwordId', 'userId'], { unique: true, where: 'revoked_at IS NULL' })
@Index(['userId', 'revokedAt'])
export class PasswordGrant extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'password_id' }) passwordId!: string;
  @ManyToOne('ProjectPassword', { nullable: false })
  @JoinColumn({ name: 'password_id' })
  credential!: unknown;
  @Column({ type: uuid, name: 'user_id' }) userId!: string;
  @ManyToOne('User', { nullable: false }) @JoinColumn({ name: 'user_id' }) user!: unknown;
  @Column({ type: timestamp, name: 'revoked_at', nullable: true }) revokedAt!: Date | null;
  @Column({ type: uuid, name: 'revoked_by', nullable: true }) revokedBy?: string;
}
@Entity('password_challenges')
@Index(['userId', 'passwordId', 'createdAt'])
@Index(['passwordId', 'createdAt'])
export class PasswordChallenge extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'grant_id' }) grantId!: string;
  @ManyToOne(() => PasswordGrant, { nullable: false })
  @JoinColumn({ name: 'grant_id' })
  grant!: PasswordGrant;
  @Column({ type: uuid, name: 'password_id' }) passwordId!: string;
  @Column({ type: uuid, name: 'user_id' }) userId!: string;
  @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @Column({ length: 64, select: false }) binding!: string;
  @Column({ length: 64, select: false }) digest!: string;
  @Column({ type: timestamp, name: 'expires_at' }) expiresAt!: Date;
  @Column({ type: timestamp, name: 'resend_at' }) resendAt!: Date;
  @Column({ type: timestamp, name: 'used_at', nullable: true }) usedAt!: Date | null;
  @Column({ type: timestamp, name: 'invalidated_at', nullable: true }) invalidatedAt!: Date | null;
  @Column({ default: false }) delivered!: boolean;
  @Column({ default: 0 }) attempts!: number;
}
@Entity('email_logs')
@Index(['templateKey', 'recipientUserId', 'eventReference'], { unique: true })
export class EmailLog extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ length: 50, name: 'template_key' }) templateKey!: string;
  @Column({ type: uuid, name: 'recipient_user_id' }) recipientUserId!: string;
  @Column({ length: 255, name: 'masked_recipient' }) maskedRecipient!: string;
  @Column({ length: 120, name: 'event_reference' }) eventReference!: string;
  @Column({ type: uuid, name: 'project_id', nullable: true }) projectId?: string;
  @Column({ length: 16, default: 'PENDING' }) status!: string;
  @Column({ default: 1 }) attempts!: number;
  @Column({ type: timestamp, name: 'sent_at', nullable: true }) sentAt?: Date;
}
