import { MigrationInterface, QueryRunner } from 'typeorm';

export class SettingsAccess1797407768371 implements MigrationInterface {
  name = 'SettingsAccess1797407768371';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "modules" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "key" character varying(120) NOT NULL, "label" character varying(100) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "parent_id" uuid, CONSTRAINT "UQ_a57f2b3bd9ebb022212e634f601" UNIQUE ("key"), CONSTRAINT "PK_7dbefd488bd96c5bf31f0ce0c95" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a1bd9c21d7179d0b411dbaf9a5" ON "modules"  ("parent_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "permissions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "key" character varying(180) NOT NULL, "action" character varying(60) NOT NULL, "label" character varying(100) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "module_id" uuid NOT NULL, CONSTRAINT "UQ_017943867ed5ceef9c03edd9745" UNIQUE ("key"), CONSTRAINT "PK_920331560282b8bd21bb02290df" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2bd2a39cbae384fa47c0fa725a" ON "permissions"  ("module_id", "action") `,
    );
    await queryRunner.query(
      `CREATE TABLE "role_permissions" ("created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_by" uuid, "role_id" uuid NOT NULL, "permission_id" uuid NOT NULL, CONSTRAINT "PK_25d24010f53bb80b78e412c9656" PRIMARY KEY ("role_id", "permission_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_17022daf3f885f7d35423e9971" ON "role_permissions"  ("permission_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "projects" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_active" boolean NOT NULL DEFAULT true, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_by" uuid, "updated_by" uuid, "key" character varying(80) NOT NULL, "name" character varying(100) NOT NULL, CONSTRAINT "UQ_63e67599567b2126cfef14e1474" UNIQUE ("key"), CONSTRAINT "UQ_2187088ab5ef2a918473cb99007" UNIQUE ("name"), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "user_projects" ("created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_by" uuid, "user_id" uuid NOT NULL, "project_id" uuid NOT NULL, CONSTRAINT "PK_f1cb6930858fc19acfac1ce4e54" PRIMARY KEY ("user_id", "project_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4c6aaf014ba0d66a74bb552272" ON "user_projects"  ("project_id") `,
    );
    await queryRunner.query(`ALTER TABLE "roles" ADD "is_active" boolean NOT NULL DEFAULT true`);
    await queryRunner.query(`ALTER TABLE "roles" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "roles" ADD "created_by" uuid`);
    await queryRunner.query(`ALTER TABLE "roles" ADD "updated_by" uuid`);
    await queryRunner.query(
      `ALTER TABLE "roles" ADD "is_system_role" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(`ALTER TABLE "roles" ADD "system_key" character varying(50)`);
    await queryRunner.query(`ALTER TABLE "roles" ADD "seed_key" character varying(50)`);
    await queryRunner.query(`ALTER TABLE "users" ADD "deleted_at" TIMESTAMP WITH TIME ZONE`);
    await queryRunner.query(`ALTER TABLE "users" ADD "created_by" uuid`);
    await queryRunner.query(`ALTER TABLE "users" ADD "updated_by" uuid`);
    await queryRunner.query(`ALTER TABLE "users" ADD "first_name" character varying(100);
 UPDATE users SET first_name=name,email=lower(btrim(email));
 ALTER TABLE users ALTER COLUMN first_name SET NOT NULL;
 UPDATE roles SET name=btrim(name);
 ALTER TABLE roles ALTER COLUMN description SET DEFAULT '';
 CREATE UNIQUE INDEX role_normalized ON roles(lower(btrim(name)));
 CREATE UNIQUE INDEX email_normalized ON users(lower(btrim(email)));
 CREATE UNIQUE INDEX project_normalized ON projects(lower(btrim(name)))`);
    await queryRunner.query(`ALTER TABLE "users" ADD "last_name" character varying(100)`);
    await queryRunner.query(`ALTER TABLE "users" ADD "mobile_number" character varying(16)`);
    await queryRunner.query(`ALTER TABLE "roles" ALTER COLUMN "name" TYPE character varying(100)`);
    await queryRunner.query(
      `ALTER TABLE "roles" ALTER COLUMN "description" TYPE character varying(500)`,
    );
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "name" TYPE character varying(100)`);
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "email" TYPE character varying(254)`);
    await queryRunner.query(
      `ALTER TABLE "settings" ALTER COLUMN "key" TYPE character varying(120)`,
    );
    await queryRunner.query(
      `ALTER TABLE "password_resets" ALTER COLUMN "token_hash" TYPE character varying(64)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5293b1a3dd413769adb83e754a" ON "roles"  ("system_key") WHERE system_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_5b91150720b0c454e58b19aaae" ON "roles"  ("seed_key") WHERE seed_key IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_73cebef0f772a208720839099b" ON "roles"  ("is_active", "created_at", "id") WHERE deleted_at IS NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8c08c72111a6cf8b7497242918" ON "users"  ("is_active", "created_at", "id") WHERE deleted_at IS NULL`,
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
      'DROP INDEX role_normalized,email_normalized,project_normalized; ALTER TABLE roles ALTER COLUMN description DROP DEFAULT',
    );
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
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_b75c92ef36f432fe68ec300a7d4"`);
    await queryRunner.query(`ALTER TABLE "users" DROP CONSTRAINT "FK_f32b1cb14a9920477bcfd63df2c"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "FK_747b580d73db0ad78963d78b076"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP CONSTRAINT "FK_4a39f3095781cdd9d6061afaae5"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_8c08c72111a6cf8b7497242918"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_73cebef0f772a208720839099b"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_5b91150720b0c454e58b19aaae"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_5293b1a3dd413769adb83e754a"`);
    await queryRunner.query(
      `ALTER TABLE "password_resets" ALTER COLUMN "token_hash" TYPE character varying`,
    );
    await queryRunner.query(`ALTER TABLE "settings" ALTER COLUMN "key" TYPE character varying`);
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "email" TYPE character varying`);
    await queryRunner.query(`ALTER TABLE "users" ALTER COLUMN "name" TYPE character varying`);
    await queryRunner.query(
      `ALTER TABLE "roles" ALTER COLUMN "description" TYPE character varying`,
    );
    await queryRunner.query(`ALTER TABLE "roles" ALTER COLUMN "name" TYPE character varying`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "mobile_number"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "last_name"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "first_name"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "updated_by"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "created_by"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "seed_key"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "system_key"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "is_system_role"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "updated_by"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "created_by"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "deleted_at"`);
    await queryRunner.query(`ALTER TABLE "roles" DROP COLUMN "is_active"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_4c6aaf014ba0d66a74bb552272"`);
    await queryRunner.query(`DROP TABLE "user_projects"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_17022daf3f885f7d35423e9971"`);
    await queryRunner.query(`DROP TABLE "role_permissions"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_2bd2a39cbae384fa47c0fa725a"`);
    await queryRunner.query(`DROP TABLE "permissions"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_a1bd9c21d7179d0b411dbaf9a5"`);
    await queryRunner.query(`DROP TABLE "modules"`);
  }
}
