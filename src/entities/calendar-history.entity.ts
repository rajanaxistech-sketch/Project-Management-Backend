import {
  Column,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { timestamp, uuid, sqlServer } from '../database/dialect';

abstract class CalendarHistory {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne('Project', { nullable: false }) @JoinColumn({ name: 'project_id' }) project!: unknown;
  @Column({ type: uuid, name: 'performed_by' }) performedBy!: string;
  @ManyToOne('User', { nullable: false }) @JoinColumn({ name: 'performed_by' }) actor!: unknown;
  @CreateDateColumn({
    type: timestamp,
    name: 'created_at',
    default: () => (sqlServer ? 'sysutcdatetime()' : 'now()'),
  })
  createdAt!: Date;
}
@Entity('content_calendar_import_batches')
@Index('calendar_batch_project', ['projectId', 'createdAt'])
export class CalendarBatch extends CalendarHistory {
  @Column({ length: 16 }) operation!: string;
  @Column({ length: 16 }) status!: string;
  @Column({ name: 'file_name', length: 255 }) fileName!: string;
  @Column({ name: 'file_checksum', length: 64 }) fileChecksum!: string;
  @Column({ name: 'previous_records', type: 'int' }) previousRecords!: number;
  @Column({ name: 'archived_records', type: 'int' }) archivedRecords!: number;
  @Column({ name: 'inserted_records', type: 'int' }) insertedRecords!: number;
  @Column({ name: 'final_active_records', type: 'int' }) finalActiveRecords!: number;
  @Column({ name: 'withdrawn_approvals', type: 'int' }) withdrawnApprovals!: number;
}
@Entity('content_calendar_events')
@Index('calendar_event_project', ['projectId', 'contentId'])
export class CalendarEvent extends CalendarHistory {
  @Column({ name: 'content_id', type: uuid }) contentId!: string;
  @ManyToOne('ContentCalendar', { nullable: false })
  @JoinColumn({ name: 'content_id' })
  content!: unknown;
  @Column({ name: 'batch_id', type: uuid, nullable: true }) batchId?: string;
  @ManyToOne('CalendarBatch', { nullable: true }) @JoinColumn({ name: 'batch_id' }) batch!: unknown;
  @Column({ length: 16 }) action!: string;
  @Column({ name: 'previous_status', length: 16, nullable: true }) previousStatus?: string;
  @Column({ name: 'previous_publication', type: timestamp, nullable: true })
  previousPublication?: Date | null;
  @Column({ length: 16 }) status!: string;
  @Column({ name: 'published_at', type: timestamp, nullable: true }) publishedAt!: Date | null;
}
