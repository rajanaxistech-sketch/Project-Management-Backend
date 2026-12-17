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
function sqlDate(value: string) {
  const midnight = new Date(value + 'T00:00:00Z');
  return new Date(midnight.getTime() - midnight.getTimezoneOffset() * 60000);
}
const date = {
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
export class ActionTrackerItem extends TrackerRecord {
  @Column({ name: 'reference_no', length: 50 }) referenceNo!: string;
  @Column(text) action!: string;
  @Column({ name: 'business_unit', type: String, length: 255, nullable: true }) businessUnit!:
    string | null;
  @Column({ length: 255 }) person!: string;
  @Column({ type: uuid, name: 'owner_id' }) ownerId!: string;
  @ManyToOne(() => User, { nullable: false }) @JoinColumn({ name: 'owner_id' }) owner!: User;
  @Column({ ...date, name: 'due_date' }) dueDate!: string;
  @Column({ type: String, length: 16 }) priority!: Priority;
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
  @Column(text) notes!: string;
}
