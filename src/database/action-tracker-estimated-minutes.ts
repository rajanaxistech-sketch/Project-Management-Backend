import { MigrationInterface, QueryRunner } from 'typeorm';

export class ActionTrackerEstimatedMinutes1798502400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE action_tracker_items ADD estimated_minutes INT NULL');
    await q.query(
      'UPDATE action_tracker_items SET estimated_minutes = CAST(ROUND(estimated_hours * 60, 0) AS INT) WHERE estimated_hours IS NOT NULL',
    );
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE action_tracker_items DROP COLUMN estimated_minutes');
  }
}
