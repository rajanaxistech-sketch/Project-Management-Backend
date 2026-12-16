import { MigrationInterface, QueryRunner } from 'typeorm';

export class MenuNavigation1797465600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE modules ADD route_path varchar(180) NULL');
    await q.query('ALTER TABLE modules ADD icon varchar(60) NULL');
    await q.query('ALTER TABLE modules ADD data_scope varchar(10) NULL');
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE modules DROP COLUMN data_scope');
    await q.query('ALTER TABLE modules DROP COLUMN icon');
    await q.query('ALTER TABLE modules DROP COLUMN route_path');
  }
}
