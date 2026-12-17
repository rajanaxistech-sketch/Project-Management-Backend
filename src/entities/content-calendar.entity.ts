import { AfterLoad, Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { Managed } from './base.entity';
import { sqlServer, timestamp, uuid } from '../database/dialect';
import { Project } from './project.entity';
import type { User } from './user.entity';
import {
  formats,
  statuses,
  platforms,
  sources,
  defaultTimezone,
} from '../constants/content-calendar';
import { Temporal } from '@js-temporal/polyfill';

const text = sqlServer ? { type: 'nvarchar' as const, length: 'MAX' } : { type: 'text' as const };
@Entity('content_calendars')
@Index('calendar_identity', ['projectId', 'platform', 'scheduledAt', 'headlineHash'], {
  unique: true,
  where: 'deleted_at IS NULL',
})
@Index(['projectId', 'publishDate', 'publishTime'])
@Index(['projectId', 'scheduledAt'])
@Index(['projectId', 'status'])
@Index(['projectId', 'format'])
export class ContentCalendar extends Managed {
  @Index() @Column({ type: uuid, name: 'project_id' }) projectId!: string;
  @ManyToOne(() => Project, { nullable: false })
  @JoinColumn({ name: 'project_id' })
  project!: Project;
  @Column({
    name: 'publish_date',
    type: 'date',
    ...(sqlServer
      ? {
          utc: true,
          transformer: { to: (d: string) => new Date(d + 'T00:00:00Z'), from: (d: string) => d },
        }
      : {}),
  })
  publishDate!: string;
  @Column({
    name: 'publish_time',
    type: 'time',
    transformer: {
      to: (t: string) => (sqlServer ? new Date('1970-01-01T' + t.slice(0, 5) + ':00Z') : t),
      from: (t: string) => t.slice(0, 5),
    },
  })
  publishTime!: string;
  // SQL Server hydrates TIME using the Node process's local offset.
  @AfterLoad() restoreWallClock() {
    if (sqlServer && this.scheduledAt && this.timezone) {
      const local = Temporal.Instant.fromEpochMilliseconds(
        this.scheduledAt.getTime(),
      ).toZonedDateTimeISO(this.timezone);
      this.publishTime = local.toPlainTime().toString({ smallestUnit: 'minute' });
      this.publishDate = local.toPlainDate().toString();
    }
  }
  @Column({ type: String, length: 100, default: defaultTimezone }) timezone!: string;
  @Column({ type: timestamp, name: 'scheduled_at' }) scheduledAt!: Date;
  @Column({ type: String, length: 32, default: 'INSTAGRAM' }) platform!: (typeof platforms)[number];
  @Column({ type: String, length: 16 }) format!: (typeof formats)[number];
  @Column({ type: String, length: 255 }) focus!: string;
  @Column(text) headline!: string;
  @Column({ name: 'headline_hash', length: 64, select: false }) headlineHash!: string;
  @Column({ ...text, name: 'business_goal', nullable: true }) businessGoal!: string | null;
  @Column({ ...text, name: 'measure_after_7_days', nullable: true }) measureAfter7Days!:
    string | null;
  @Column({ type: String, length: 16, default: 'PLANNED' }) status!: (typeof statuses)[number];
  @Column({ ...text, nullable: true }) caption!: string | null;
  @Column({ ...text, nullable: true }) hashtags!: string | null;
  @Column({ ...text, nullable: true }) link!: string | null;
  @Column({ type: timestamp, name: 'published_at', nullable: true }) publishedAt!: Date | null;
  @Column({ type: String, length: 10, default: 'MANUAL' }) source!: (typeof sources)[number];
  @Index() declare deletedAt: Date | null;
  @Column({ type: uuid, name: 'deleted_by', nullable: true }) deletedBy?: string;
  @ManyToOne('User', { nullable: true }) @JoinColumn({ name: 'deleted_by' }) deleter?: User;
}
