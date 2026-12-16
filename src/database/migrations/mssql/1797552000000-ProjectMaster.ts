import { MigrationInterface, QueryRunner } from 'typeorm';
export class ProjectMaster1797552000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE projects DROP CONSTRAINT UQ_2187088ab5ef2a918473cb99007');
    await q.query(
      'ALTER TABLE projects ALTER COLUMN name nvarchar(150) COLLATE Latin1_General_100_CI_AS_SC NOT NULL',
    );
    await q.query(
      "UPDATE projects SET name=TRIM(name) WHERE DATALENGTH(name)<>DATALENGTH(TRIM(name)); WHILE EXISTS(SELECT 1 FROM projects WHERE name LIKE '%  %') UPDATE projects SET name=REPLACE(name,'  ',' ') WHERE name LIKE '%  %'",
    );
    await q.query(
      "ALTER TABLE projects ADD CONSTRAINT project_spaces CHECK (DATALENGTH(name)=DATALENGTH(TRIM(name)) AND name NOT LIKE '%  %')",
    );
    await q.query(
      'ALTER TABLE projects ADD CONSTRAINT UQ_2187088ab5ef2a918473cb99007 UNIQUE(name)',
    );
    await q.query(
      'ALTER TABLE projects ADD deleted_by uniqueidentifier NULL CONSTRAINT project_deleter REFERENCES users(id)',
    );
    await q.query('CREATE INDEX project_active ON projects(is_active)');
    await q.query('CREATE INDEX project_deleted ON projects(deleted_at)');
  }
  async down(q: QueryRunner) {
    await q.query('DROP INDEX project_active ON projects; DROP INDEX project_deleted ON projects');
    await q.query(
      'ALTER TABLE projects DROP CONSTRAINT project_deleter,project_spaces,UQ_2187088ab5ef2a918473cb99007',
    );
    await q.query('ALTER TABLE projects DROP COLUMN deleted_by');
    await q.query(
      'ALTER TABLE projects ALTER COLUMN name nvarchar(100) COLLATE DATABASE_DEFAULT NOT NULL',
    );
    await q.query(
      'ALTER TABLE projects ADD CONSTRAINT UQ_2187088ab5ef2a918473cb99007 UNIQUE(name)',
    );
  }
}
