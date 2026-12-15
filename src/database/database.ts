import { source } from './data-source';
import { run } from './command';
import { APP_ENV } from '../config/env';
void run(async () => {
  if (!source.migrations.length) throw Error('No migration files found');
  console.log('Pending migrations:', (await source.showMigrations()) ? 'yes' : 'none');
  const applied = await source.runMigrations({ transaction: 'all' });
  console.log(APP_ENV, 'schema up to date. Applied', applied.length, ...applied.map((m) => m.name));
});
