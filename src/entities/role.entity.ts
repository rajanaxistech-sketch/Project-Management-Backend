import { Entity, Column } from 'typeorm';
import { Base } from './base.entity';
import { RoleName } from '../enums/role.enum';
@Entity('roles')
export class Role extends Base {
  @Column({ type: 'varchar', unique: true }) name!: RoleName;
  @Column() description!: string;
}
