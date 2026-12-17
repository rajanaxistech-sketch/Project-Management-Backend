import { MigrationInterface, QueryRunner } from 'typeorm';
export class DocumentLibrary1797897600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE "document_folders" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "project_id" uuid NOT NULL, "description" text, "normalized_name" character varying(512) NOT NULL, "updated_by" uuid, "deleted_at" TIMESTAMP WITH TIME ZONE, "deleted_by" uuid, "deletion_batch_id" uuid, "deletion_root" boolean NOT NULL DEFAULT false, "purging" boolean NOT NULL DEFAULT false, "name" character varying(150) NOT NULL, "parent_folder_id" uuid, "created_by" uuid NOT NULL, CONSTRAINT "UQ_425fecb382a380b9a74a1a8f89e" UNIQUE ("id", "project_id"), CONSTRAINT "FK_6af77f85c3bd6028186a217eff0" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_1d648771790740dc9b07e5d6b3f" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_5a95b0fe16e48234d799ff57351" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_b1a0b7ac0e19871bb92d1b91be4" FOREIGN KEY ("parent_folder_id", "project_id") REFERENCES "document_folders" ("id", "project_id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_e10d1bcba475f9258801e0d1d82" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_0307e252e6c13b4ff3ade731523" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_6af77f85c3bd6028186a217eff" ON "document_folders"  ("project_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_0de108049c32dcb4dafea03c4c" ON "document_folders"  ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_b32e95a816b9051628162b3e92" ON "document_folders"  ("deletion_batch_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_30db32a329050baf1d013a5714" ON "document_folders"  ("parent_folder_id") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "document_root_folder" ON "document_folders"  ("project_id", "normalized_name") WHERE deleted_at IS NULL AND parent_folder_id IS NULL',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_d147d27a2a9c94a8d58d2ab8c2" ON "document_folders"  ("project_id", "parent_folder_id", "normalized_name") WHERE deleted_at IS NULL AND parent_folder_id IS NOT NULL',
    );
    await q.query(
      'CREATE INDEX "IDX_b1a0b7ac0e19871bb92d1b91be" ON "document_folders"  ("project_id", "parent_folder_id") ',
    );
    await q.query(
      'CREATE TABLE "document_files" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "project_id" uuid NOT NULL, "description" text, "normalized_name" character varying(512) NOT NULL, "updated_by" uuid, "deleted_at" TIMESTAMP WITH TIME ZONE, "deleted_by" uuid, "deletion_batch_id" uuid, "deletion_root" boolean NOT NULL DEFAULT false, "purging" boolean NOT NULL DEFAULT false, "name" character varying(255) NOT NULL, "folder_id" uuid, "uploaded_by" uuid NOT NULL, "original_name" character varying(255) NOT NULL, "storage_key" character varying(200) NOT NULL, "storage_provider" character varying(5) NOT NULL, "extension" character varying(16) NOT NULL, "mime_type" character varying(150) NOT NULL, "file_type" character varying(20) NOT NULL, "file_size" bigint NOT NULL, "checksum" character varying(64) NOT NULL, CONSTRAINT "UQ_ace363b5ec0a8179efd3a108fae" UNIQUE ("storage_key"), CONSTRAINT "FK_af78ce57e6561408f39df97d870" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_a272a8adcd54ebc3cfeed4884f5" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_66a9a3c7aa631ec702be18b24ee" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_930ad9840b97ec2cd45a994111f" FOREIGN KEY ("folder_id", "project_id") REFERENCES "document_folders" ("id", "project_id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_4a574a0eb724a82daeb4e918bd3" FOREIGN KEY ("uploaded_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_15e5583cf50fcf0066e2cb57227" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_af78ce57e6561408f39df97d87" ON "document_files"  ("project_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_192888253ad4840e019a58edb3" ON "document_files"  ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_904bdbb03dcc195b5b7fcd07e9" ON "document_files"  ("deletion_batch_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_eacf52f1c3e0203694e0b485ac" ON "document_files"  ("folder_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_4a574a0eb724a82daeb4e918bd" ON "document_files"  ("uploaded_by") ',
    );
    await q.query(
      'CREATE INDEX "IDX_a8d0583f872e8407f665f717f4" ON "document_files"  ("extension") ',
    );
    await q.query(
      'CREATE INDEX "IDX_6b334cfb5f11a89fd3b09d135b" ON "document_files"  ("file_type") ',
    );
    await q.query(
      'CREATE INDEX "IDX_93a5a2aad87161b0c8adc6b825" ON "document_files"  ("checksum") ',
    );
    await q.query(
      'CREATE INDEX "IDX_9cbb3ee65d0030096985110762" ON "document_files"  ("project_id", "created_at") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "document_root_file" ON "document_files"  ("project_id", "normalized_name") WHERE deleted_at IS NULL AND folder_id IS NULL',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_79b51dbebdc914146e68798671" ON "document_files"  ("project_id", "folder_id", "normalized_name") WHERE deleted_at IS NULL AND folder_id IS NOT NULL',
    );
    await q.query(
      'CREATE INDEX "IDX_930ad9840b97ec2cd45a994111" ON "document_files"  ("project_id", "folder_id") ',
    );
    await q.query(
      'CREATE TABLE "document_activities" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "project_id" uuid NOT NULL, "file_id" uuid, "folder_id" uuid, "action" character varying(50) NOT NULL, "performed_by" uuid NOT NULL, "metadata" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2625c9174991995e3c6e887e51d" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_9ed11fc12d0c7519f7ecb6752b" ON "document_activities"  ("file_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_fc3781e0b2709e3fc7af621cd9" ON "document_activities"  ("folder_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_e4231cf2f2ef75b5a7d82e70c5" ON "document_activities"  ("project_id", "created_at") ',
    );
    await q.query(
      'CREATE TABLE "document_cleanup" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "storage_key" character varying(200) NOT NULL, "storage_provider" character varying(5) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_1aef477bea0d4f18089cc7de8a1" UNIQUE ("storage_key"), CONSTRAINT "PK_6632ecd5a667e92c9e53ecd8f8d" PRIMARY KEY ("id"))',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE document_cleanup');
    await q.query('DROP TABLE document_activities');
    await q.query('DROP TABLE document_files');
    await q.query('DROP TABLE document_folders');
  }
}
