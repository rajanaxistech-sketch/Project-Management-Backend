import { MigrationInterface, QueryRunner } from 'typeorm';
export class ActionTracker1797811200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'CREATE TABLE "action_tracker_settings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "project_id" uuid NOT NULL, "created_by" uuid NOT NULL, "updated_by" uuid, "tracker_name" character varying(255) NOT NULL, "tracker_owner_id" uuid NOT NULL, CONSTRAINT "FK_92f178828604e34e3dca07d4f27" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_5a18077c0f2370e1273ab61b0c2" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_5ee0e646148677e07b8642b7f0f" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_9d8dbe5cd11160c1fcf077e6a38" FOREIGN KEY ("tracker_owner_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_815817607b095b62a1e8b2a5f90" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_92f178828604e34e3dca07d4f2" ON "action_tracker_settings"  ("project_id") ',
    );
    await q.query(
      'CREATE TABLE "action_tracker_items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "project_id" uuid NOT NULL, "created_by" uuid NOT NULL, "updated_by" uuid, "reference_no" character varying(50) NOT NULL, "action" text NOT NULL, "business_unit" character varying(255), "person" character varying(255) NOT NULL, "owner_id" uuid NOT NULL, "due_date" date NOT NULL, "priority" character varying(16) NOT NULL, "status" character varying(24) NOT NULL DEFAULT \'NOT_STARTED\', "why_it_matters" text, "date_raised" date NOT NULL, "completed_at" TIMESTAMP WITH TIME ZONE, "source" character varying(10) NOT NULL DEFAULT \'MANUAL\', "identity_hash" character varying(64) NOT NULL, "deleted_at" TIMESTAMP WITH TIME ZONE, "deleted_by" uuid, CONSTRAINT "tracker_source" CHECK (source IN (\'MANUAL\',\'EXCEL\')), CONSTRAINT "tracker_status" CHECK (status IN (\'NOT_STARTED\',\'IN_PROGRESS\',\'WAITING_ON_THEM\',\'WAITING_ON_US\',\'ON_HOLD\',\'COMPLETED\',\'CANCELLED\')), CONSTRAINT "tracker_priority" CHECK (priority IN (\'CRITICAL\',\'HIGH\',\'MEDIUM\',\'LOW\')), CONSTRAINT "tracker_reference" CHECK (reference_no = UPPER(reference_no)), CONSTRAINT "tracker_dates" CHECK (due_date >= date_raised), CONSTRAINT "FK_3d460197e72518f6b941694bbc9" FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_c1aebf225bb2347b54ca8bf18d0" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_9cda41b83aab7b11640aa6baef2" FOREIGN KEY ("updated_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_85427f1c5e0a4bd5634dc2bc9ba" FOREIGN KEY ("owner_id") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_54b638ea31be4ee0c7acf6bc9d0" FOREIGN KEY ("deleted_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_23ff450ac12e864e987638f04dd" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_809e1999ea824fefdcf6363069" ON "action_tracker_items"  ("deleted_at") ',
    );
    await q.query(
      'CREATE INDEX "IDX_9638c165de029abe46d7188172" ON "action_tracker_items"  ("project_id", "identity_hash") ',
    );
    await q.query(
      'CREATE INDEX "IDX_f7307b30a7ea1c70799ab6e4cc" ON "action_tracker_items"  ("project_id", "priority") ',
    );
    await q.query(
      'CREATE INDEX "IDX_79d5fc7577fc2039b9d8a6636c" ON "action_tracker_items"  ("project_id", "status") ',
    );
    await q.query(
      'CREATE INDEX "IDX_9504cdd8901e6ae7f5d5d50877" ON "action_tracker_items"  ("project_id", "due_date") ',
    );
    await q.query(
      'CREATE INDEX "IDX_4e2595503241d4f9f4ac0fbce5" ON "action_tracker_items"  ("project_id", "owner_id") ',
    );
    await q.query(
      'CREATE UNIQUE INDEX "IDX_6e53b2ae901e2e2e69cf977ce5" ON "action_tracker_items"  ("project_id", "reference_no") ',
    );
    await q.query(
      'CREATE INDEX "IDX_3d460197e72518f6b941694bbc" ON "action_tracker_items"  ("project_id") ',
    );
    await q.query(
      'CREATE TABLE "action_tracker_updates" ("created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_by" uuid, "id" uuid NOT NULL DEFAULT gen_random_uuid(), "action_id" uuid NOT NULL, "notes" text NOT NULL, CONSTRAINT "tracker_author" CHECK (created_by IS NOT NULL), CONSTRAINT "FK_e2cfce74e1f0accf6ba8cacc8fe" FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_71af4bea052199a3138bab5fbf0" FOREIGN KEY ("action_id") REFERENCES "action_tracker_items" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "PK_387a29a993a93a0ca3470d7b078" PRIMARY KEY ("id"))',
    );
    await q.query(
      'CREATE INDEX "IDX_db33e27fbd7d0b6da5d078ffe9" ON "action_tracker_updates"  ("action_id", "created_at", "id") ',
    );
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE action_tracker_updates');
    await q.query('DROP TABLE action_tracker_items');
    await q.query('DROP TABLE action_tracker_settings');
  }
}
