import { MigrationInterface, QueryRunner } from 'typeorm';
export async function calendarPreflight(q: QueryRunner) {
  if (!(await q.hasTable('content_calendars'))) return;
  const batches = await q.hasTable('content_calendar_import_batches');
  if (batches !== (await q.hasTable('content_calendar_events')))
    throw Error('Incomplete calendar history schema');
  const duplicates = await q.query(
    'SELECT COUNT(*) AS n FROM (SELECT project_id,platform,scheduled_at,headline_hash FROM content_calendars WHERE deleted_at IS NULL GROUP BY project_id,platform,scheduled_at,headline_hash HAVING COUNT(*)>1) conflicts',
  );
  if (Number(duplicates[0].n))
    throw Error('Resolve duplicate calendar identities before upgrading');
}
export class CalendarV81798243200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await calendarPreflight(q);
    const sql = q.connection.options.type === 'mssql';
    const id = sql ? 'uniqueidentifier' : 'uuid',
      time = sql ? 'datetimeoffset' : 'timestamptz',
      str = sql ? 'nvarchar' : 'varchar';
    const common = `id ${id} DEFAULT ${sql ? 'NEWSEQUENTIALID()' : 'gen_random_uuid()'} PRIMARY KEY,
 project_id ${id} NOT NULL REFERENCES projects(id),performed_by ${id} NOT NULL REFERENCES users(id),
 created_at ${time} NOT NULL DEFAULT ${sql ? 'sysutcdatetime()' : 'now()'},status ${str}(16) NOT NULL`;
    await q.query(`CREATE TABLE content_calendar_import_batches (${common},
 operation ${str}(16) NOT NULL,file_name ${str}(255) NOT NULL,file_checksum ${str}(64) NOT NULL,
 previous_records int NOT NULL, archived_records int NOT NULL, inserted_records int NOT NULL,final_active_records int NOT NULL,withdrawn_approvals int NOT NULL)`);
    await q.query(
      'CREATE INDEX calendar_batch_project ON content_calendar_import_batches(project_id,created_at)',
    );
    await q.query(`CREATE TABLE content_calendar_events (${common},
 content_id ${id} NOT NULL REFERENCES content_calendars(id), batch_id ${id} NULL REFERENCES content_calendar_import_batches(id),
 action ${str}(16) NOT NULL,previous_status ${str}(16) NULL,previous_publication ${time} NULL,published_at ${time} NULL)`);
    await q.query(
      'CREATE INDEX calendar_event_project ON content_calendar_events(project_id,content_id)',
    );
  }
  async down(q: QueryRunner) {
    for (const table of ['content_calendar_events', 'content_calendar_import_batches']) {
      if (Number((await q.query('SELECT COUNT(*) AS n FROM ' + table))[0].n))
        throw Error('Calendar history exists. Restore a verified backup.');
    }
    await q.query('DROP TABLE content_calendar_events');
    await q.query('DROP TABLE content_calendar_import_batches');
  }
}
