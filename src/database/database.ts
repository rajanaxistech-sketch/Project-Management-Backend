import { ProjectMaster1797552000000 } from './migrations/mssql/1797552000000-ProjectMaster';
import { source } from './data-source';
import { run } from './command';
import { APP_ENV, local } from '../config/env';
void run(async () => {
  if (local?.LOCAL_DB_SYNCHRONIZE) {
    if (!['localhost', '127.0.0.1', '::1'].includes(local.LOCAL_DB_HOST))
      throw Error('Synchronization requires loopback');
    const existing: { name: string }[] = await source.query(
      "SELECT name FROM sys.tables WHERE is_ms_shipped=0 AND schema_id=SCHEMA_ID('dbo')",
    );
    const expected = new Set(source.entityMetadatas.map((e) => e.tableName));
    if (existing.some((t) => !expected.has(t.name)))
      throw Error(
        'Unexpected tables or migration history. Review database before synchronization.',
      );
    // Apply the reviewed widening in place. Never let sync drop/recreate the name column.
    if (existing.some((t) => t.name === 'projects')) {
      await source.transaction(async (m) => {
        const [legacy] = await m.query(
          "SELECT 1 AS legacy WHERE COL_LENGTH('dbo.projects','name')=200 AND COL_LENGTH('dbo.projects','deleted_by') IS NULL",
        );
        if (legacy) await new ProjectMaster1797552000000().up(m.queryRunner!);
      });
    }
    const diff = await source.driver.createSchemaBuilder().log();
    if (
      diff.upQueries.some((q) =>
        /\b(DROP|TRUNCATE|DELETE FROM|ALTER COLUMN|sp_rename)\b/i.test(q.query),
      )
    )
      throw Error('Unsafe schema change. Review migrations before proceeding.');
    if (diff.upQueries.length) await source.synchronize(false);
    console.log('Local schema synchronized. Statements:', diff.upQueries.length);
    return;
  }
  if (!source.migrations.length) throw Error('No migration files found');
  console.log('Pending migrations:', (await source.showMigrations()) ? 'yes' : 'none');
  const applied = await source.runMigrations({ transaction: 'all' });
  console.log(APP_ENV, 'schema up to date. Applied', applied.length, ...applied.map((m) => m.name));
});
