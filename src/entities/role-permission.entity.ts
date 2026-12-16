import { Entity, PrimaryColumn, Index, ManyToOne, JoinColumn } from 'typeorm';
import { Mapping } from './base.entity';
import { uuid } from '../database/dialect';
import { Role } from './role.entity';
import { Permission } from './permission.entity';
@Entity('role_permissions')
export class RolePermission extends Mapping {
  @PrimaryColumn({ name: 'role_id', type: uuid }) roleId!: string;
  @ManyToOne(() => Role, { nullable: false }) @JoinColumn({ name: 'role_id' }) role!: Role;
  @Index() @PrimaryColumn({ name: 'permission_id', type: uuid }) permissionId!: string;
  @ManyToOne(() => Permission, { nullable: false })
  @JoinColumn({ name: 'permission_id' })
  permission!: Permission;
}
