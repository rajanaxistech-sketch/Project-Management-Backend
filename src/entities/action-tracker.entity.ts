import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  Index,
  DeleteDateColumn,
  PrimaryGeneratedColumn,
  Check,
} from 'typeorm';
import { Base, Mapping } from './base.entity';
import { Project } from './project.entity';
import { User } from './user.entity';
import { sqlServer, uuid, timestamp } from '../database/dialect';
import { Priority, Status, Source } from '../constants/action-tracker';
const text = sqlServer ? { type: 'nvarchar' as const, length: 'MAX' } : { type: 'text' as const };
// TypeORM's SQL Server utc option rebuilds input UTC fields as local time.
// Supply the local fields of UTC midnight so tedious writes the same DATE it reads.
function sqlDate(value: string | null) {
  if (!value) return value;
  const midnight = new Date(value + 'T00:00:00Z');
  return new Date(midnight.getTime() - midnight.getTimezoneOffset() * 60000);
}
export const date = {
  type: 'date' as const,
  ...(sqlServer ? { utc: true, transformer: { to: sqlDate, from: (d: string) => d } } : {}),
};
abstract class TrackerRecord extends Base {
  @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
  @Column({ type: uuid, name: 'created_by' }) createdBy!: string;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'created_by' }) creator!: User;
  @Column({ type: uuid, name: 'updated_by', nullable: true }) updatedBy?: string;
  @ManyToOne(() => User) @JoinColumn({ name: 'updated_by' }) updater?: User;
}
@Entity('action_tracker_settings')
@Index(['projectId'], { unique: true })
export class ActionTrackerSetting extends TrackerRecord {
  @Column({ name: 'tracker_name', length: 255 }) trackerName!: string;
  @Column({ type: uuid, name: 'tracker_owner_id' }) trackerOwnerId!: string;
  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'tracker_owner_id' })
  trackerOwner!: User;
}
@Entity('action_tracker_items')
@Index(['projectId'])
@Index(['projectId', 'referenceNo'], { unique: true })
@Index(['projectId', 'ownerId'])
@Index('tracker_creator', ['projectId', 'createdBy'])
@Index(['projectId', 'dueDate'])
@Index(['projectId', 'status'])
@Index(['projectId', 'priority'])
@Index(['projectId', 'identityHash'])
@Check('tracker_dates', 'due_date >= date_raised')
@Check(
  'tracker_reference',
  sqlServer
    ? 'reference_no COLLATE Latin1_General_100_BIN2 = UPPER(reference_no)'
    : 'reference_no = UPPER(reference_no)',
)
@Check('tracker_priority', "priority IN ('" + Object.values(Priority).join("','") + "')")
@Check('tracker_status', "status IN ('" + Object.values(Status).join("','") + "')")
@Check('tracker_source', "source IN ('MANUAL','EXCEL')")
@Index('tracker_category', ['taskCategoryId'])
@Index('tracker_project_category', ['projectId', 'taskCategoryId'])
export class ActionTrackerItem extends TrackerRecord {
  @Column({ name: 'task_category_id', type: uuid, nullable: true }) taskCategoryId!: string | null;
  @ManyToOne('TaskCategory', { nullable: true, onDelete: 'NO ACTION' })
  @JoinColumn([
    { name: 'task_category_id', referencedColumnName: 'id' },
    { name: 'project_id', referencedColumnName: 'projectId' },
  ])
  taskCategory!: import('./task-category.entity').TaskCategory | null;
  @Column({ name: 'reference_no', length: 50 }) referenceNo!: string;
  @Column(text) action!: string;
  @Column({ name: 'business_unit', type: String, length: 255, nullable: true }) businessUnit!:
    string | null;
  @Column({ type: String, length: 255, nullable: true }) person!: string | null;
  // Keep the existing indexed owner FK as the V5 assignee.
  @Column({ type: uuid, name: 'owner_id', nullable: true }) ownerId!: string | null;
  @ManyToOne(() => User) @JoinColumn({ name: 'owner_id' }) owner!: User | null;
  @Column({ ...date, name: 'due_date', nullable: true }) dueDate!: string | null;
  @Column({ type: String, length: 16, nullable: true }) priority!: Priority | null;
  @Column({ type: uuid, name: 'assigned_by', nullable: true }) assignedBy!: string | null;
  @ManyToOne(() => User) @JoinColumn({ name: 'assigned_by' }) assigner?: User;
  @Column({ type: timestamp, name: 'assigned_at', nullable: true }) assignedAt!: Date | null;
  @Column({ type: timestamp, name: 'first_assigned_at', nullable: true })
  firstAssignedAt!: Date | null;
  @Column({ name: 'legacy_assigned', default: false }) legacyAssigned!: boolean;
  @Column({
    name: 'estimated_hours',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
    transformer: {
      to: (n: number | null) => n,
      from: (n: string | null) => (n == null ? null : Number(n)),
    },
  })
  estimatedHours!: number | null;
  @Column({ name: 'estimated_minutes', type: 'int', nullable: true })
  estimatedMinutes!: number | null;
  @Column({ ...text, name: 'drive_link', nullable: true }) driveLink!: string | null;
  @Column({ length: 10, default: 'INTERNAL' }) origin!: string;
  @Column({ default: 1 }) version!: number;
  @Column({ type: String, length: 24, default: Status.NOT_STARTED }) status!: Status;
  @Column({ ...text, name: 'why_it_matters', nullable: true }) whyItMatters!: string | null;
  @Column({ ...date, name: 'date_raised' }) dateRaised!: string;
  @Column({ type: timestamp, name: 'completed_at', nullable: true }) completedAt!: Date | null;
  @Column({ type: String, length: 10, default: Source.MANUAL }) source!: Source;
  @Column({ name: 'identity_hash', length: 64, select: false }) identityHash!: string;
  @Index() @DeleteDateColumn({ name: 'deleted_at', type: timestamp }) deletedAt!: Date | null;
  @Column({ name: 'deleted_by', type: uuid, nullable: true }) deletedBy?: string;
  @ManyToOne(() => User) @JoinColumn({ name: 'deleted_by' }) deleter?: User;
}
@Entity('action_tracker_updates')
@Check('tracker_author', 'created_by IS NOT NULL')
@Index(['actionId', 'createdAt', 'id'])
export class ActionTrackerUpdate extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'action_id' }) actionId!: string;
  @ManyToOne(() => ActionTrackerItem, { nullable: false })
  @JoinColumn({ name: 'action_id' })
  item!: ActionTrackerItem;
  @Column({ length: 16, default: 'INTERNAL' }) visibility!: string;
  @Column(text) notes!: string;
}

const json = sqlServer ? 'simple-json' : 'jsonb';
@Entity('action_retask_requests')
@Index('tracker_pending', ['actionId'], { unique: true, where: "status = 'PENDING'" })
export class ActionRetaskRequest extends Base {
  @Column({ name: 'action_id', type: uuid }) actionId!: string;
  @ManyToOne(() => ActionTrackerItem, { nullable: false })
  @JoinColumn({ name: 'action_id' })
  item!: ActionTrackerItem;
  @Column({ name: 'requested_by', type: uuid }) requestedBy!: string;
  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'requested_by' })
  requester!: User;
  @Column({ ...text, name: 'request_reason' }) requestReason!: string;
  @Column({ type: json, name: 'original_data' }) originalData!: object;
  @Column({ type: json, name: 'proposed_changes' }) proposedChanges!: object;
  @Column({ name: 'action_version' }) actionVersion!: number;
  @Column({ length: 12, default: 'PENDING' }) status!: string;
  @Column({ name: 'reviewed_by', type: uuid, nullable: true }) reviewedBy!: string | null;
  @ManyToOne(() => User) @JoinColumn({ name: 'reviewed_by' }) reviewer?: User;
  @Column({ name: 'reviewed_at', type: timestamp, nullable: true }) reviewedAt!: Date | null;
  @Column({ ...text, name: 'review_remarks', nullable: true }) reviewRemarks!: string | null;
  @Column({ name: 'withdrawn_at', type: timestamp, nullable: true }) withdrawnAt!: Date | null;
}
@Entity('action_activity')
@Index('tracker_activity', ['actionId', 'createdAt'])
export class ActionActivity extends Mapping {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'action_id', type: uuid }) actionId!: string;
  @ManyToOne(() => ActionTrackerItem, { nullable: false })
  @JoinColumn({ name: 'action_id' })
  item!: ActionTrackerItem;
  @Column({ name: 'project_id', type: uuid }) projectId!: string;
  @Column({ name: 'note_visibility', type: String, length: 16, nullable: true })
  noteVisibility?: string;
  @Column({ name: 'event_type', length: 32 }) eventType!: string;
  @Column({ type: json, name: 'old_values', nullable: true }) oldValues?: object;
  @Column({ type: json, name: 'new_values', nullable: true }) newValues?: object;
}
