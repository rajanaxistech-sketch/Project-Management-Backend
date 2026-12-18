import { createHash } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';
export class TrackerV51797984000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    const ms = q.connection.options.type === 'mssql';
    const id = ms ? 'uniqueidentifier' : 'uuid',
      ts = ms ? 'datetimeoffset' : 'timestamptz',
      str = ms ? 'nvarchar' : 'varchar',
      text = ms ? 'nvarchar(max)' : 'text',
      json = ms ? text : 'jsonb',
      now = ms ? 'sysutcdatetime()' : 'now()',
      generated = ms ? 'NEWSEQUENTIALID()' : 'gen_random_uuid()';
    const table = 'ALTER TABLE action_tracker_items ';
    for (const [name, type] of [
      ['owner_id', id],
      ['person', str + '(255)'],
      ['priority', str + '(16)'],
      ['due_date', 'date'],
    ])
      await q.query(
        table + 'ALTER COLUMN ' + name + (ms ? ' ' + type + ' NULL' : ' DROP NOT NULL'),
      );
    for (const field of [
      'assigned_by ' + id + ' NULL REFERENCES users(id)',
      'assigned_at ' + ts + ' NULL',
      'first_assigned_at ' + ts + ' NULL',
      'legacy_assigned ' + (ms ? 'bit NOT NULL DEFAULT 0' : 'boolean NOT NULL DEFAULT false'),
      'estimated_hours decimal(10,2) NULL',
      'drive_link ' + text + ' NULL',
      'origin ' + str + "(10) NOT NULL DEFAULT 'INTERNAL'",
      'version int NOT NULL DEFAULT 1',
    ])
      await q.query(table + 'ADD ' + field);
    await backfillTracker(q);
    await q.query('CREATE INDEX tracker_creator ON action_tracker_items(project_id,created_by)');
    await q.query(
      'ALTER TABLE action_tracker_updates ADD visibility ' +
        str +
        "(16) NOT NULL DEFAULT 'INTERNAL'",
    );
    const base =
      'id ' +
      id +
      ' NOT NULL DEFAULT ' +
      generated +
      ' PRIMARY KEY, created_at ' +
      ts +
      ' NOT NULL DEFAULT ' +
      now +
      ', action_id ' +
      id +
      ' NOT NULL REFERENCES action_tracker_items(id), ';
    await q.query(
      'CREATE TABLE action_retask_requests (' +
        base +
        'updated_at ' +
        ts +
        ' NOT NULL DEFAULT ' +
        now +
        ', requested_by ' +
        id +
        ' NOT NULL REFERENCES users(id), request_reason ' +
        text +
        ' NOT NULL, original_data ' +
        json +
        ' NOT NULL, proposed_changes ' +
        json +
        ' NOT NULL, action_version int NOT NULL, status ' +
        str +
        "(12) NOT NULL DEFAULT 'PENDING', reviewed_by " +
        id +
        ' NULL REFERENCES users(id), reviewed_at ' +
        ts +
        ' NULL, review_remarks ' +
        text +
        ' NULL, withdrawn_at ' +
        ts +
        ' NULL)',
    );
    await q.query(
      "CREATE UNIQUE INDEX tracker_pending ON action_retask_requests(action_id) WHERE status = 'PENDING'",
    );
    await q.query(
      'CREATE TABLE action_activity (' +
        base +
        'created_by ' +
        id +
        ' NULL REFERENCES users(id), project_id ' +
        id +
        ' NOT NULL, event_type ' +
        str +
        '(32) NOT NULL, note_visibility ' +
        str +
        '(16) NULL, old_values ' +
        json +
        ' NULL, new_values ' +
        json +
        ' NULL)',
    );
    await q.query('CREATE INDEX tracker_activity ON action_activity(action_id,created_at)');
  }
  async down() {
    throw Error('Restore a verified pre-V5 backup to roll back without losing history.');
  }
}
export async function backfillTracker(q: QueryRunner) {
  const ms = q.connection.options.type === 'mssql';
  await q.query(
    'UPDATE action_tracker_items SET legacy_assigned=' +
      (ms ? '1' : 'true') +
      ' WHERE owner_id IS NOT NULL',
  );
  await q.query(
    "UPDATE action_tracker_items SET origin='CLIENT' WHERE created_by IN (SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.seed_key='client')",
  );
  // V5 duplicate matching no longer depends on the free-text Person field.
  const date = (key: string) =>
    ms ? 'CONVERT(char(10),' + key + ',23)' : 'to_char(' + key + ",'YYYY-MM-DD')";
  const rows = await q.query(
    'SELECT id,action,owner_id,' +
      date('date_raised') +
      ' AS raised,' +
      date('due_date') +
      ' AS due FROM action_tracker_items',
  );
  for (const row of rows) {
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          row.action.trim().replace(/\s+/gu, ' ').toLowerCase(),
          row.owner_id?.toLowerCase() ?? null,
          row.raised,
          row.due,
        ]),
      )
      .digest('hex');
    await q.query(
      'UPDATE action_tracker_items SET identity_hash=' + (ms ? '@0 WHERE id=@1' : '$1 WHERE id=$2'),
      [hash, row.id],
    );
  }
}
