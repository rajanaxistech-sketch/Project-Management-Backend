import { Entity, Column } from 'typeorm';
import { Base } from './base.entity';
@Entity('settings')
export class Setting extends Base {
  @Column({ unique: true, length: 120 }) key!: string;
  @Column() value!: string;
}
