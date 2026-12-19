import { Company } from './company.entity';
import { timestamp, uuid } from '../database/dialect';
import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { Managed } from './base.entity';
import { Role } from './role.entity';
@Entity('users')
@Index(['isActive', 'createdAt', 'id'], { where: 'deleted_at IS NULL' })
export class User extends Managed {
  @Index() @Column({ type: uuid, name: 'company_id', nullable: true }) companyId!: string | null;
  @ManyToOne(() => Company, { nullable: true })
  @JoinColumn({ name: 'company_id' })
  company!: Company;
  @Column({ name: 'restrict_projects', default: false }) restrictProjects!: boolean;
  @Column({ name: 'first_name', length: 100 }) firstName!: string;
  @Column({ name: 'last_name', nullable: true, type: String, length: 100 }) lastName?:
    string | null;
  @Column({ name: 'mobile_number', nullable: true, type: String, length: 16 }) mobileNumber?:
    string | null;
  @Column({ length: 100 }) name!: string;
  @Column({ unique: true, length: 254 }) email!: string;
  @Column({ select: false }) password!: string;
  @Index() @ManyToOne(() => Role, { nullable: false }) @JoinColumn({ name: 'role_id' }) role!: Role;
  @Column({ name: 'token_version', default: 0, select: false }) tokenVersion!: number;
  @Column({ name: 'last_login_at', type: timestamp, nullable: true }) lastLoginAt!: Date | null;
}
