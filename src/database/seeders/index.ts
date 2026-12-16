import { lockAccess } from '../dialect';
import { seedPermissions } from './permission.seeder';
import { seedProjects } from './project.seeder';
import { run } from '../command';
import { source } from '../data-source';
import { seedRoles } from './role.seeder';
import { seedAdmin } from './admin.seeder';
import { seedSettings } from './setting.seeder';
void run(async () => {
  const created = await source.transaction(async (manager) => {
    await lockAccess(manager);
    return {
      roles: await seedRoles(manager),
      catalog: await seedPermissions(manager),
      projects: await seedProjects(manager),
      administrators: await seedAdmin(manager),
      settings: await seedSettings(manager),
    };
  });
  console.log('New records (menu metadata synchronized)', created);
});
