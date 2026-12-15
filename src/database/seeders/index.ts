import { run } from '../command';
import { source } from '../data-source';
import { seedRoles } from './role.seeder';
import { seedAdmin } from './admin.seeder';
import { seedSettings } from './setting.seeder';
void run(async () => {
  const created = await source.transaction(async (manager) => {
    await manager.query('SELECT pg_advisory_xact_lock(48215)');
    return {
      roles: await seedRoles(manager),
      administrators: await seedAdmin(manager),
      settings: await seedSettings(manager),
    };
  });
  console.log('New records (existing records skipped)', created);
});
