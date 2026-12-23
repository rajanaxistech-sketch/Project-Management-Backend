import { MigrationInterface, QueryRunner } from 'typeorm';
export class TaskCategoryV91798329600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    const sql = q.connection.options.type === 'mssql';
    const id = sql ? 'uniqueidentifier' : 'uuid',
      time = sql ? 'datetimeoffset' : 'timestamptz',
      str = sql ? 'nvarchar' : 'varchar',
      now = sql ? 'sysutcdatetime()' : 'now()';
    const common = `id ${id} DEFAULT ${sql ? 'NEWSEQUENTIALID()' : 'gen_random_uuid()'} PRIMARY KEY,
project_id ${id} NOT NULL REFERENCES projects(id),
created_at ${time} NOT NULL DEFAULT ${now}, created_by ${id} NULL REFERENCES users(id)`;
    await q.query(`CREATE TABLE task_categories (${common},
name ${str}(100) NOT NULL, normalized_name ${str}(300) ${sql ? 'COLLATE Latin1_General_100_BIN2' : ''} NOT NULL,
is_active ${sql ? 'bit NOT NULL DEFAULT 1' : 'boolean NOT NULL DEFAULT true'},
updated_at ${time} NOT NULL DEFAULT ${now},updated_by ${id} NULL REFERENCES users(id),
deleted_at ${time} NULL,deleted_by ${id} NULL REFERENCES users(id),
CONSTRAINT task_category_project_key UNIQUE(id,project_id))`);
    await q.query(
      'CREATE UNIQUE INDEX task_category_name ON task_categories(project_id,normalized_name) WHERE deleted_at IS NULL',
    );
    await q.query('CREATE INDEX task_category_active ON task_categories(project_id,is_active)');
    await q.query(
      `CREATE TABLE task_category_events (${common},company_id ${id} NOT NULL REFERENCES companies(id),category_id ${id} NOT NULL REFERENCES task_categories(id),event_type ${str}(32) NOT NULL,old_name ${str}(100) NULL,new_name ${str}(100) NULL)`,
    );
    await q.query(
      'CREATE INDEX task_category_history ON task_category_events(category_id,created_at)',
    );
    await q.query(`ALTER TABLE action_tracker_items ADD task_category_id ${id} NULL`);
    await q.query(
      'ALTER TABLE action_tracker_items ADD CONSTRAINT tracker_category_fk FOREIGN KEY(task_category_id,project_id) REFERENCES task_categories(id,project_id) ON DELETE NO ACTION',
    );
    await q.query('CREATE INDEX tracker_category ON action_tracker_items(task_category_id)');
    await q.query(
      'CREATE INDEX tracker_project_category ON action_tracker_items(project_id,task_category_id)',
    );
  }
  async down(q: QueryRunner) {
    const sql = q.connection.options.type === 'mssql';
    await q.query('ALTER TABLE action_tracker_items DROP CONSTRAINT tracker_category_fk');
    for (const key of ['tracker_category', 'tracker_project_category'])
      await q.query('DROP INDEX ' + key + (sql ? ' ON action_tracker_items' : ''));
    await q.query('ALTER TABLE action_tracker_items DROP COLUMN task_category_id');
    await q.query('DROP TABLE task_category_events');
    await q.query('DROP TABLE task_categories');
  }
}
