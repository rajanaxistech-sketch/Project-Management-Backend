import { MigrationInterface, QueryRunner } from 'typeorm';

export class MenuNavigation1797465600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE modules ADD route_path nvarchar(180) NULL');
    await q.query('ALTER TABLE modules ADD icon nvarchar(60) NULL');
    await q.query('ALTER TABLE modules ADD data_scope nvarchar(10) NULL');
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE modules DROP COLUMN data_scope');
    await q.query('ALTER TABLE modules DROP COLUMN icon');
    await q.query('ALTER TABLE modules DROP COLUMN route_path');
  }
}
