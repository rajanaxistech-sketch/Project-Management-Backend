import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSettingsSchema1797407584157 implements MigrationInterface {
  name = 'InitialSettingsSchema1797407584157';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "roles" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_c1433d71a4838793a49dcad46ab" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_e5a52fc6f7a8dae64f645b09146" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_8651ace7d160b9cf59cd0e0e2ef" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_e9f58bffa9bdcc402c0438a60cd" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "name" nvarchar(100) NOT NULL, "description" nvarchar(500) NOT NULL CONSTRAINT "DF_6521db71370e3fecb07064ce930" DEFAULT '', "is_system_role" bit NOT NULL CONSTRAINT "DF_917fb937fb332ed0c14846c9a61" DEFAULT 0, "system_key" nvarchar(50), "seed_key" nvarchar(50), CONSTRAINT "UQ_648e3f5447f725579d7d4ffdfb7" UNIQUE ("name"), CONSTRAINT "PK_c1433d71a4838793a49dcad46ab" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5293b1a3dd413769adb83e754a" ON "roles" ("system_key") WHERE system_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5b91150720b0c454e58b19aaae" ON "roles" ("seed_key") WHERE seed_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_73cebef0f772a208720839099b" ON "roles" ("is_active", "created_at", "id") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_a3ffb1c0c8416b9fc6f907b7433" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_c9b5b525a96ddc2c5647d7f7fa5" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_6d596d799f9cb9dac6f7bf7c23c" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_20c7aea6112bef71528210f631d" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "first_name" nvarchar(100) NOT NULL, "last_name" nvarchar(100), "mobile_number" nvarchar(16), "name" nvarchar(100) NOT NULL, "email" nvarchar(254) NOT NULL, "password" nvarchar(255) NOT NULL, "token_version" int NOT NULL CONSTRAINT "DF_347caee2b7b7cca8fe647786354" DEFAULT 0, "last_login_at" datetimeoffset, "role_id" uniqueidentifier NOT NULL, CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a2cecd1a3531c0b041e29ba46e" ON "users" ("role_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8c08c72111a6cf8b7497242918" ON "users" ("is_active", "created_at", "id") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `CREATE TABLE "settings" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_0669fe20e252eb692bf4d344975" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_915e1b0ee0eff342016e10c513e" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_81388e904dd40892f0f7d549089" DEFAULT sysutcdatetime(), "key" nvarchar(120) NOT NULL, "value" nvarchar(255) NOT NULL, CONSTRAINT "UQ_c8639b7626fa94ba8265628f214" UNIQUE ("key"), CONSTRAINT "PK_0669fe20e252eb692bf4d344975" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "password_resets" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_4816377aa98211c1de34469e742" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_17a89f73110f4d21bfdd1172a33" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_13c30098f274732a3d65d1c2a98" DEFAULT sysutcdatetime(), "token_hash" nvarchar(64) NOT NULL, "expires_at" datetimeoffset NOT NULL, "used_at" datetimeoffset, "user_id" uniqueidentifier NOT NULL, CONSTRAINT "UQ_323290a9239ad3d397ad78018ec" UNIQUE ("token_hash"), CONSTRAINT "PK_4816377aa98211c1de34469e742" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f7a4c3bc48f24df007936d217b" ON "password_resets" ("user_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "modules" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_7dbefd488bd96c5bf31f0ce0c95" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_ddfe513651086b094687837eede" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_9eaf8ee40ae6318aceaa90f396a" DEFAULT sysutcdatetime(), "key" nvarchar(120) NOT NULL, "label" nvarchar(100) NOT NULL, "sort_order" int NOT NULL CONSTRAINT "DF_75d507d3b218746afbab80a173b" DEFAULT 0, "is_active" bit NOT NULL CONSTRAINT "DF_e43f81528a1e06ee00e8ff395c5" DEFAULT 1, "parent_id" uniqueidentifier, CONSTRAINT "UQ_a57f2b3bd9ebb022212e634f601" UNIQUE ("key"), CONSTRAINT "PK_7dbefd488bd96c5bf31f0ce0c95" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a1bd9c21d7179d0b411dbaf9a5" ON "modules" ("parent_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "permissions" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_920331560282b8bd21bb02290df" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_337088ff813c697c964f49f58fd" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_b01aa3668b2d129f4bf24f002cf" DEFAULT sysutcdatetime(), "key" nvarchar(180) NOT NULL, "action" nvarchar(60) NOT NULL, "label" nvarchar(100) NOT NULL, "sort_order" int NOT NULL CONSTRAINT "DF_3e0fcba6fd3d243d63d5bb7b8d2" DEFAULT 0, "is_active" bit NOT NULL CONSTRAINT "DF_67f9ede5c9877307048f957a1c9" DEFAULT 1, "module_id" uniqueidentifier NOT NULL, CONSTRAINT "UQ_017943867ed5ceef9c03edd9745" UNIQUE ("key"), CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2bd2a39cbae384fa47c0fa725a" ON "permissions" ("module_id", "action") `,
    );
    await queryRunner.query(
      `CREATE TABLE "role_permissions" ("created_at" datetimeoffset NOT NULL CONSTRAINT "DF_61b711957d7b61b17a5625eb0ee" DEFAULT sysutcdatetime(), "created_by" uniqueidentifier, "role_id" uniqueidentifier NOT NULL, "permission_id" uniqueidentifier NOT NULL, CONSTRAINT "PK_25d24010f53bb80b78e412c9656" PRIMARY KEY ("role_id", "permission_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_17022daf3f885f7d35423e9971" ON "role_permissions" ("permission_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "projects" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_6271df0a7aed1d6c0691ce6ac50" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_301eb04c3ee67cb2ab9cb2ab7b0" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_b9317874583ab06dcdd7a34c5b4" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_ea746fd451f018320450aa00137" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "key" nvarchar(80) NOT NULL, "name" nvarchar(100) NOT NULL, CONSTRAINT "UQ_63e67599567b2126cfef14e1474" UNIQUE ("key"), CONSTRAINT "UQ_2187088ab5ef2a918473cb99007" UNIQUE ("name"), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "user_projects" ("created_at" datetimeoffset NOT NULL CONSTRAINT "DF_f66cb9d659ba37ad98125e011ab" DEFAULT sysutcdatetime(), "created_by" uniqueidentifier, "user_id" uniqueidentifier NOT NULL, "project_id" uniqueidentifier NOT NULL, CONSTRAINT "PK_f1cb6930858fc19acfac1ce4e54" PRIMARY KEY ("user_id", "project_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4c6aaf014ba0d66a74bb552272" ON "user_projects" ("project_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "roles" ADD CONSTRAINT "FK_4a39f3095781cdd9d6061afaae5" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "roles" ADD CONSTRAINT "FK_747b580d73db0ad78963d78b076" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_f32b1cb14a9920477bcfd63df2c" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_b75c92ef36f432fe68ec300a7d4" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "FK_a2cecd1a3531c0b041e29ba46e1" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "password_resets" ADD CONSTRAINT "FK_f7a4c3bc48f24df007936d217be" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "modules" ADD CONSTRAINT "FK_a1bd9c21d7179d0b411dbaf9a55" FOREIGN KEY ("parent_id") REFERENCES "modules"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "permissions" ADD CONSTRAINT "FK_738f46bb9ac6ea356f1915835d0" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_a731453130efd9b40d4ab5f9620" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_178199805b901ccd220ab7740ec" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" ADD CONSTRAINT "FK_17022daf3f885f7d35423e9971e" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_8a7ccdb94bcc8635f933c8f8080" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_458ce18ebdb792c80257bc96678" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_projects" ADD CONSTRAINT "FK_61e5311dfbc18fd60ce832ab4dd" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_projects" ADD CONSTRAINT "FK_86ef6061f6f13aa9252b12cbe87" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_projects" ADD CONSTRAINT "FK_4c6aaf014ba0d66a74bb5522726" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "user_projects" DROP CONSTRAINT "FK_4c6aaf014ba0d66a74bb5522726"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_projects" DROP CONSTRAINT "FK_86ef6061f6f13aa9252b12cbe87"`,
    );
    await queryRunner.query(
      `ALTER TABLE "user_projects" DROP CONSTRAINT "FK_61e5311dfbc18fd60ce832ab4dd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_458ce18ebdb792c80257bc96678"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_8a7ccdb94bcc8635f933c8f8080"`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_17022daf3f885f7d35423e9971e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_178199805b901ccd220ab7740ec"`,
    );
    await queryRunner.query(
      `ALTER TABLE "role_permissions" DROP CONSTRAINT "FK_a731453130efd9b40d4ab5f9620"`,
    );
    await queryRunner.query(
      `ALTER TABLE "permissions" DROP CONSTRAINT "FK_738f46bb9ac6ea356f1915835d0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "modules" DROP CONSTRAINT "FK_a1bd9c21d7179d0b411dbaf9a55"`,
    );
    await queryRunner.query(
      `ALTER TABLE "password_resets" DROP CONSTRAINT "FK_f7a4c3bc48f24df007936d217be"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_a2cecd1a3531c0b041e29ba46e1"`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_b75c92ef36f432fe68ec300a7d4"`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_f32b1cb14a9920477bcfd63df2c"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "FK_747b580d73db0ad78963d78b076"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "FK_4a39f3095781cdd9d6061afaae5"`);
    await queryRunner.query(`DROP INDEX "IDX_4c6aaf014ba0d66a74bb552272" ON "user_projects"`);
    await queryRunner.query(`DROP TABLE "user_projects"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP INDEX "IDX_17022daf3f885f7d35423e9971" ON "role_permissions"`);
    await queryRunner.query(`DROP TABLE "role_permissions"`);
    await queryRunner.query(`DROP INDEX "IDX_2bd2a39cbae384fa47c0fa725a" ON "permissions"`);
    await queryRunner.query(`DROP TABLE "permissions"`);
    await queryRunner.query(`DROP INDEX "IDX_a1bd9c21d7179d0b411dbaf9a5" ON "modules"`);
    await queryRunner.query(`DROP TABLE "modules"`);
    await queryRunner.query(`DROP INDEX "IDX_f7a4c3bc48f24df007936d217b" ON "password_resets"`);
    await queryRunner.query(`DROP TABLE "password_resets"`);
    await queryRunner.query(`DROP TABLE "settings"`);
    await queryRunner.query(`DROP INDEX "IDX_8c08c72111a6cf8b7497242918" ON "users"`);
    await queryRunner.query(`DROP INDEX "IDX_a2cecd1a3531c0b041e29ba46e" ON "users"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP INDEX "IDX_73cebef0f772a208720839099b" ON "roles"`);
    await queryRunner.query(`DROP INDEX "IDX_5b91150720b0c454e58b19aaae" ON "roles"`);
    await queryRunner.query(`DROP INDEX "IDX_5293b1a3dd413769adb83e754a" ON "roles"`);
    await queryRunner.query(`DROP TABLE "roles"`);
  }
}
