import { MigrationInterface, QueryRunner } from 'typeorm';
export class ProjectMaster1797552000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    // Existing project_normalized unique index enforces lower(btrim(name)).
    await q.query(
      'ALTER TABLE projects ALTER COLUMN name TYPE varchar(150), ADD COLUMN deleted_by uuid CONSTRAINT project_deleter REFERENCES users(id)',
    );
    await q.query(
      "UPDATE projects SET name=regexp_replace(btrim(name),' +',' ','g') WHERE name<>btrim(name) OR name LIKE '%  %'",
    );
    await q.query(
      "ALTER TABLE projects ADD CONSTRAINT project_spaces CHECK (name = btrim(name) AND name NOT LIKE '%  %')",
    );
    await q.query('CREATE INDEX project_active ON projects(is_active)');
    await q.query('CREATE INDEX project_deleted ON projects(deleted_at)');
  }
  async down(q: QueryRunner) {
    await q.query('DROP INDEX project_active; DROP INDEX project_deleted');
    await q.query(
      'ALTER TABLE projects DROP CONSTRAINT project_spaces, DROP COLUMN deleted_by, ALTER COLUMN name TYPE varchar(100)',
    );
  }
}
