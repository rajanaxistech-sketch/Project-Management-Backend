import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  Index,
  ManyToOne,
  JoinColumn,
  DeleteDateColumn,
  Unique,
  CreateDateColumn,
} from 'typeorm';
import { Base } from './base.entity';
import { uuid, timestamp, sqlServer } from '../database/dialect';
import type { User } from './user.entity';
import type { Project } from './project.entity';
import type { Category } from '../constants/document-types';

abstract class Entry extends Base {
  @Index() @Column({ name: 'project_id', type: uuid }) projectId!: string;
  @ManyToOne('Project', { nullable: false }) @JoinColumn({ name: 'project_id' }) project?: Project;
  @Column({
    type: sqlServer ? 'nvarchar' : 'text',
    ...(sqlServer ? { length: 'MAX' } : {}),
    nullable: true,
  })
  description!: string | null;
  @Column({ name: 'normalized_name', length: 512 }) normalizedName!: string;
  @Column({ name: 'updated_by', type: uuid, nullable: true }) updatedBy!: string | null;
  @ManyToOne('User') @JoinColumn({ name: 'updated_by' }) updater?: User;
  @Index() @DeleteDateColumn({ name: 'deleted_at', type: timestamp }) deletedAt!: Date | null;
  @Column({ name: 'deleted_by', type: uuid, nullable: true }) deletedBy!: string | null;
  @ManyToOne('User') @JoinColumn({ name: 'deleted_by' }) deleter?: User;
  @Index() @Column({ name: 'deletion_batch_id', type: uuid, nullable: true }) deletionBatchId!:
    string | null;
  @Column({ name: 'deletion_root', default: false }) deletionRoot!: boolean;
  @Column({ name: 'purging', default: false }) purging!: boolean;
}
@Entity('document_folders')
@Unique(['id', 'projectId'])
@Index(['projectId', 'parentFolderId'])
@Index(['projectId', 'parentFolderId', 'normalizedName'], {
  unique: true,
  where: 'deleted_at IS NULL AND parent_folder_id IS NOT NULL',
})
@Index('document_root_folder', ['projectId', 'normalizedName'], {
  unique: true,
  where: 'deleted_at IS NULL AND parent_folder_id IS NULL',
})
export class DocumentFolder extends Entry {
  @Column({ length: 150 }) name!: string;
  @Index() @Column({ name: 'parent_folder_id', type: uuid, nullable: true }) parentFolderId!:
    string | null;
  @ManyToOne(() => DocumentFolder)
  @JoinColumn([
    { name: 'project_id', referencedColumnName: 'projectId' },
    { name: 'parent_folder_id', referencedColumnName: 'id' },
  ])
  parent?: DocumentFolder;
  @Column({ name: 'created_by', type: uuid }) createdBy!: string;
  @ManyToOne('User', { nullable: false }) @JoinColumn({ name: 'created_by' }) creator?: User;
}
@Entity('document_files')
@Index(['projectId', 'folderId'])
@Index(['projectId', 'folderId', 'normalizedName'], {
  unique: true,
  where: 'deleted_at IS NULL AND folder_id IS NOT NULL',
})
@Index('document_root_file', ['projectId', 'normalizedName'], {
  unique: true,
  where: 'deleted_at IS NULL AND folder_id IS NULL',
})
@Index(['projectId', 'createdAt'])
export class DocumentFile extends Entry {
  @Column({ length: 255 }) name!: string;
  @Index() @Column({ name: 'folder_id', type: uuid, nullable: true }) folderId!: string | null;
  @ManyToOne(() => DocumentFolder)
  @JoinColumn([
    { name: 'project_id', referencedColumnName: 'projectId' },
    { name: 'folder_id', referencedColumnName: 'id' },
  ])
  folder?: DocumentFolder;
  @Column({ name: 'uploaded_by', type: uuid }) uploadedBy!: string;
  @Index()
  @ManyToOne('User', { nullable: false })
  @JoinColumn({ name: 'uploaded_by' })
  uploader?: User;
  @Column({ name: 'original_name', length: 255 }) originalName!: string;
  @Column({ name: 'storage_key', unique: true, length: 200 }) storageKey!: string;
  @Column({ name: 'storage_provider', length: 5 }) storageProvider!: 'LOCAL' | 'S3';
  @Index() @Column({ length: 16 }) extension!: string;
  @Column({ name: 'mime_type', length: 150 }) mimeType!: string;
  @Index() @Column({ name: 'file_type', type: String, length: 20 }) fileType!: Category;
  @Column({ name: 'file_size', type: 'bigint', transformer: { to: Number, from: Number } })
  fileSize!: number;
  @Index() @Column({ length: 64 }) checksum!: string;
}
@Entity('document_activities')
@Index(['projectId', 'createdAt'])
export class DocumentActivity {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'project_id', type: uuid }) projectId!: string;
  @Index() @Column({ name: 'file_id', type: uuid, nullable: true }) fileId?: string;
  @Index() @Column({ name: 'folder_id', type: uuid, nullable: true }) folderId?: string;
  @Column({ length: 50 }) action!: string;
  @Column({ name: 'performed_by', type: uuid }) performedBy!: string;
  @Column({ type: 'simple-json', nullable: true }) metadata?: Record<string, unknown>;
  @CreateDateColumn({ name: 'created_at', type: timestamp }) createdAt!: Date;
}
// Durable intent recorded before writing objects or retiring replaced bytes.
@Entity('document_cleanup')
export class DocumentCleanup {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ name: 'storage_key', length: 200, unique: true }) storageKey!: string;
  @Column({ name: 'storage_provider', length: 5 }) storageProvider!: 'LOCAL' | 'S3';
  @CreateDateColumn({ name: 'created_at', type: timestamp }) createdAt!: Date;
}
