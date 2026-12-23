import { MigrationInterface, QueryRunner } from 'typeorm';

export class TaskCategoryDefaultSeeder1798416000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    const sql = q.connection.options.type === 'mssql';
    const time = sql ? 'datetimeoffset' : 'timestamptz';
    await q.query(`ALTER TABLE projects ADD task_categories_seeded_at ${time} NULL`);
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE projects DROP COLUMN task_categories_seeded_at');
  }
}
