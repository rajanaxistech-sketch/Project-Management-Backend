import { MigrationInterface, QueryRunner } from 'typeorm';
export class ContentCalendar1797724800000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE "content_calendars" ("id" uniqueidentifier NOT NULL CONSTRAINT "DF_7c3aee558b3311bc4cf308924f2" DEFAULT NEWSEQUENTIALID(), "created_at" datetimeoffset NOT NULL CONSTRAINT "DF_9e614bae91cf3de038027bd2045" DEFAULT sysutcdatetime(), "updated_at" datetimeoffset NOT NULL CONSTRAINT "DF_f949fb633b06aca142e8807e73a" DEFAULT sysutcdatetime(), "is_active" bit NOT NULL CONSTRAINT "DF_6fd71f33f40f99587fe3688795d" DEFAULT 1, "deleted_at" datetimeoffset, "created_by" uniqueidentifier, "updated_by" uniqueidentifier, "project_id" uniqueidentifier NOT NULL, "publish_date" date NOT NULL, "publish_time" time NOT NULL, "timezone" nvarchar(100) NOT NULL CONSTRAINT "DF_2f1fe60262b501e7e2cf6f97c46" DEFAULT \'Europe/London\', "scheduled_at" datetimeoffset NOT NULL, "platform" nvarchar(32) NOT NULL CONSTRAINT "DF_b9c83cd72d32736b28a234fbb48" DEFAULT \'INSTAGRAM\', "format" nvarchar(16) NOT NULL, "focus" nvarchar(255) NOT NULL, "headline" nvarchar(MAX) NOT NULL, "headline_hash" nvarchar(64) NOT NULL, "business_goal" nvarchar(MAX), "measure_after_7_days" nvarchar(MAX), "status" nvarchar(16) NOT NULL CONSTRAINT "DF_e7a79c040f92a41e190f3aa547f" DEFAULT \'PLANNED\', "caption" nvarchar(MAX), "hashtags" nvarchar(MAX), "link" nvarchar(MAX), "published_at" datetimeoffset, "source" nvarchar(10) NOT NULL CONSTRAINT "DF_59a08cf138e9a85ce81f73b4878" DEFAULT \'MANUAL\', "deleted_by" uniqueidentifier, CONSTRAINT "FK_63f9ab1872161094854aaaf4cd2" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_9c8b37654510be3a086d7cb7bad" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_d1fa9de53616ff43c0d97015866" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_1bab5fee30a84f58510142fd109" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_7c3aee558b3311bc4cf308924f2" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_d1fa9de53616ff43c0d9701586" ON "content_calendars" ("project_id") ',
    );
    await q.query(
      'CREATE INDEX "IDX_070fb3572226f002766f14fd3d" ON "content_calendars" ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_f0d82c19f808ee82de673468dd" ON "content_calendars" ("project_id", "format") ',
    );
    await q.query(
      'CREATE INDEX "IDX_ba9659f23ebcf4df8dc0d5c9db" ON "content_calendars" ("project_id", "status") ',
    );
    await q.query(
      'CREATE INDEX "IDX_ee54e2aa10997b030b4b6040e2" ON "content_calendars" ("project_id", "scheduled_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_3b8e39dd920f6bb498f8ebe44d" ON "content_calendars" ("project_id", "publish_date", "publish_time") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "calendar_identity" ON "content_calendars" ("project_id", "platform", "scheduled_at", "headline_hash") WHERE deleted_at IS NULL',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE content_calendars');
  }
}
