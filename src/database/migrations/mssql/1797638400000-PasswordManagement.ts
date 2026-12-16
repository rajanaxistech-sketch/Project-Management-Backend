import { MigrationInterface, QueryRunner } from 'typeorm';
export class PasswordManagement1797638400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE "password_categories" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_6156792870967c709ccf52be027" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_3716da54bc917bf8af4bca1b08d" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_d8ac2884789660be04b253ae581" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_74ea4ad27adcc1a2219bed17c15" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "deleted_by" uniqueidentifier, "name" nvarchar(150) COLLATE Latin1_General_100_CI_AS_SC NOT NULL, "seed_key" nvarchar(30), CONSTRAINT "UQ_20ba66fdd3316928482b40af831" UNIQUE ("name"), CONSTRAINT "category_spaces" CHECK (DATALENGTH(name)=DATALENGTH(TRIM(name)) AND name NOT LIKE \'%  %\'), CONSTRAINT "FK_4d00c7bf6be0598785c45af4a57" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_75cd91c5dd66a35b83628487f62" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_dcf30f9e498bcca2b66d067e003" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_6156792870967c709ccf52be027" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_8bb654265bdd47c242a859eaa3" ON "password_categories" ("seed_key") WHERE seed_key IS NOT NULL',
    );
    await q.query(
      'CREATE INDEX "IDX_bdec6ece20694446986b59ea02" ON "password_categories" ("is_active", "deleted_at") ',
    );
    await q.query(
      'CREATE TABLE "project_passwords" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_44c87ae8574f66689d4d1e93808" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_6e552c9f8d0c8e84caeffd5a0b9" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_1a2be85957ad7fe12a07e8a47f2" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_ac1b5dde7f8ccb9b91f0d5a7477" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "deleted_by" uniqueidentifier, "project_id" uniqueidentifier NOT NULL, "category_id" uniqueidentifier NOT NULL, "username" nvarchar(255) COLLATE Latin1_General_100_BIN2 NOT NULL, "access_as" nvarchar(100), "encrypted_password" nvarchar(MAX) NOT NULL, "password_iv" nvarchar(16) NOT NULL, "password_auth_tag" nvarchar(24) NOT NULL, "key_version" nvarchar(12) NOT NULL, "password_updated_at" datetimeoffset NOT NULL, "two_factor_status" nvarchar(10) NOT NULL CONSTRAINT "DF_9dca7549661ec87b5e04df4763a" DEFAULT \'UNKNOWN\', "comments" nvarchar(2000), CONSTRAINT "FK_ea925cebd062c1ddd3bd9de2054" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_1ab68a35b6e8a182278ee75ab3d" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_37597f677f44c21b34bcb2b5a6f" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_7572d85905f83761ed4cef4339c" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_50f8fab98dbcaab2f7674f45d37" FOREIGN KEY ("category_id") REFERENCES "password_categories" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_44c87ae8574f66689d4d1e93808" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_7572d85905f83761ed4cef4339" ON "project_passwords" ("project_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_50f8fab98dbcaab2f7674f45d3" ON "project_passwords" ("category_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_01a05d4ed04c96bcb798855cf6" ON "project_passwords" ("username") ',
    );
    await q.query(
      'CREATE INDEX "IDX_ac1b5dde7f8ccb9b91f0d5a747" ON "project_passwords" ("is_active") ',
    );
    await q.query(
      'CREATE INDEX "IDX_a22ade0f63b114c06b5f467d12" ON "project_passwords" ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_7a4f6b0bea5a28da9dcd4b6f89" ON "project_passwords" ("project_id", "is_active", "deleted_at") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "password_identity" ON "project_passwords" ("project_id", "category_id", "username") WHERE deleted_at IS NULL',
    );
    await q.query(
      'CREATE TABLE "password_recipients" ("created_at" datetimeoffset NOT NULL CONSTRAINT "DF_773793910772b25037f1135e5eb" DEFAULT sysutcdatetime(), "created_by" uniqueidentifier, "id" uniqueidentifier NOT NULL CONSTRAINT "DF_255a249ab93de538749fac3a744" DEFAULT NEWSEQUENTIALID(), "password_id" uniqueidentifier NOT NULL, "user_id" uniqueidentifier, "external_name" nvarchar(150), "recipient_type" nvarchar(20) NOT NULL, CONSTRAINT "recipient_identity" CHECK ((user_id IS NULL AND external_name IS NOT NULL) OR (user_id IS NOT NULL AND external_name IS NULL)), CONSTRAINT "FK_7c00a54bb029db41c4415d5395d" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_e3a69ae0e460439838a6c44af23" FOREIGN KEY ("password_id") REFERENCES "project_passwords" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_9a4bcdd2993177b87b06c761ac1" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_255a249ab93de538749fac3a744" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_631f2781af6d5ffb478c881b39" ON "password_recipients" ("password_id", "recipient_type", "external_name") WHERE external_name IS NOT NULL',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_76d24316f82714c90532e89a03" ON "password_recipients" ("password_id", "recipient_type", "user_id") WHERE user_id IS NOT NULL',
    );
    await q.query(
      'CREATE TABLE "password_audit_logs" ("created_at" datetimeoffset NOT NULL CONSTRAINT "DF_cf26d284a507ea83ec8d90ed31e" DEFAULT sysutcdatetime(), "created_by" uniqueidentifier, "id" uniqueidentifier NOT NULL CONSTRAINT "DF_daabade37707448fe87f308e609" DEFAULT NEWSEQUENTIALID(), "project_id" uniqueidentifier, "password_id" uniqueidentifier, "category_id" uniqueidentifier, "action" nvarchar(50) NOT NULL, "changed_fields" ntext NOT NULL, "counts" ntext, CONSTRAINT "FK_59ed22fe2ae787235d7fceafbbe" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_b50f0e835bc813e8cb69d66cdd2" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_3aadf9463aae1564d0dde2a01d1" FOREIGN KEY ("password_id") REFERENCES "project_passwords" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_5080465bf0d4e2785964d16d7ce" FOREIGN KEY ("category_id") REFERENCES "password_categories" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_daabade37707448fe87f308e609" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_7b115a94a03004fac26c9d514e" ON "password_audit_logs" ("password_id", "created_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_f105d1ea8b92f269f035221213" ON "password_audit_logs" ("project_id", "created_at") ',
    );
    await q.query(
      'CREATE TABLE "password_nonces" ("fingerprint" nvarchar(64) NOT NULL, "nonce" nvarchar(24) NOT NULL, CONSTRAINT "PK_415cf90e8d6e5d261b0c1c461b3" PRIMARY KEY ("fingerprint", "nonce"))',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE password_nonces');
    await q.query('DROP TABLE password_audit_logs');
    await q.query('DROP TABLE password_recipients');
    await q.query('DROP TABLE project_passwords');
    await q.query('DROP TABLE password_categories');
  }
}
