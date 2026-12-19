import { Entity, Column, Index } from 'typeorm';
import { Managed } from './base.entity';
import { uuid, sqlServer } from '../database/dialect';
@Entity('companies')
@(sqlServer
  ? Index('company_normalized', ['name'], { unique: true })
  : Index('company_normalized', { synchronize: false }))
export class Company extends Managed {
  @Column({ length: 200, ...(sqlServer ? { collation: 'Latin1_General_100_CI_AS_SC' } : {}) })
  name!: string;
  @Column({ type: String, length: 255, nullable: true }) email?: string | null;
  @Column({ type: String, length: 30, nullable: true }) phone?: string | null;
  @Column({ type: String, length: 2048, nullable: true }) website?: string | null;
  @Column({
    type: sqlServer ? 'nvarchar' : 'text',
    ...(sqlServer ? { length: 'MAX' } : {}),
    nullable: true,
  })
  address?: string | null;
  @Column({ type: uuid, name: 'deleted_by', nullable: true }) deletedBy?: string;
}
