import { date } from './action-tracker.entity';
import { Column, Entity, Index, JoinColumn, ManyToOne, DeleteDateColumn, Check } from 'typeorm';
import { Base } from './base.entity';
import { uuid, timestamp } from '../database/dialect';
abstract class ProjectRecord extends Base {
  @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne('Project', { nullable: false }) @JoinColumn({ name: 'project_id' }) project!: unknown;
}
@Entity('action_work_logs')
@Index(['userId', 'workDate'])
@Index(['projectId', 'actionId'])
@Check('positive_hours', 'hours > 0 AND hours <= 24')
export class ActionWorkLog extends ProjectRecord {
  @Column({ type: uuid, name: 'action_id' }) actionId!: string;
  @ManyToOne('ActionTrackerItem', { nullable: false })
  @JoinColumn({ name: 'action_id' })
  action!: unknown;
  @Column({ type: uuid, name: 'user_id' }) userId!: string;
  @ManyToOne('User', { nullable: false }) @JoinColumn({ name: 'user_id' }) user!: unknown;
  @Column({ ...date, name: 'work_date' }) workDate!: string;
  @Column({
    type: 'decimal',
    precision: 4,
    scale: 2,
    transformer: { to: (n: number) => n, from: Number },
  })
  hours!: number;
  @Column({ length: 2000, default: '' }) description!: string;
  @Column({ type: uuid, name: 'created_by' }) createdBy!: string;
  @Column({ type: uuid, name: 'updated_by', nullable: true }) updatedBy?: string;
  @Column({ type: uuid, name: 'deleted_by', nullable: true }) deletedBy?: string;
  @DeleteDateColumn({ type: timestamp, name: 'deleted_at' }) deletedAt!: Date | null;
}
@Entity('approval_requests')
@Index('approval_pending', ['projectId', 'module', 'resourceId', 'requestType'], {
  unique: true,
  where: "status='PENDING'",
})
@Index(['projectId', 'status', 'createdAt'])
export class Approval extends ProjectRecord {
  @Column({ length: 32 }) module!: string;
  @Column({ type: uuid, name: 'resource_id' }) resourceId!: string;
  @Column({ length: 64, name: 'resource_version' }) resourceVersion!: string;
  @Column({ length: 64, name: 'request_type' }) requestType!: string;
  @Column({ type: uuid, name: 'requested_by' }) requestedBy!: string;
  @ManyToOne('User', { nullable: false }) @JoinColumn({ name: 'requested_by' }) requester!: unknown;
  @Column({ length: 12, default: 'PENDING' }) status!: string;
  @Column({ type: uuid, name: 'reviewed_by', nullable: true }) reviewedBy?: string;
  @Column({ type: timestamp, name: 'reviewed_at', nullable: true }) reviewedAt?: Date;
  @Column({ length: 2000, name: 'review_remarks', nullable: true }) reviewRemarks?: string;
}
