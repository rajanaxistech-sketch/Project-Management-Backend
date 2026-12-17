import { MigrationInterface, QueryRunner } from 'typeorm';
export class ContentCalendar1797724800000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE "content_calendars" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "is_active" boolean NOT NULL DEFAULT true, "deleted_at" TIMESTAMP WITH TIME ZONE, "created_by" uuid, "updated_by" uuid, "project_id" uuid NOT NULL, "publish_date" date NOT NULL, "publish_time" TIME NOT NULL, "timezone" character varying(100) NOT NULL DEFAULT \'Europe/London\', "scheduled_at" TIMESTAMP WITH TIME ZONE NOT NULL, "platform" character varying(32) NOT NULL DEFAULT \'INSTAGRAM\', "format" character varying(16) NOT NULL, "focus" character varying(255) NOT NULL, "headline" text NOT NULL, "headline_hash" character varying(64) NOT NULL, "business_goal" text, "measure_after_7_days" text, "status" character varying(16) NOT NULL DEFAULT \'PLANNED\', "caption" text, "hashtags" text, "link" text, "published_at" TIMESTAMP WITH TIME ZONE, "source" character varying(10) NOT NULL DEFAULT \'MANUAL\', "deleted_by" uuid, CONSTRAINT "FK_63f9ab1872161094854aaaf4cd2" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_9c8b37654510be3a086d7cb7bad" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_d1fa9de53616ff43c0d97015866" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_1bab5fee30a84f58510142fd109" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_7c3aee558b3311bc4cf308924f2" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_d1fa9de53616ff43c0d9701586" ON "content_calendars"  ("project_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_070fb3572226f002766f14fd3d" ON "content_calendars"  ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_f0d82c19f808ee82de673468dd" ON "content_calendars"  ("project_id", "format") ',
    );
    await q.query(
      'CREATE INDEX "IDX_ba9659f23ebcf4df8dc0d5c9db" ON "content_calendars"  ("project_id", "status") ',
    );
    await q.query(
      'CREATE INDEX "IDX_ee54e2aa10997b030b4b6040e2" ON "content_calendars"  ("project_id", "scheduled_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_3b8e39dd920f6bb498f8ebe44d" ON "content_calendars"  ("project_id", "publish_date", "publish_time") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "calendar_identity" ON "content_calendars"  ("project_id", "platform", "scheduled_at", "headline_hash") WHERE deleted_at IS NULL',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE content_calendars');
  }
}
