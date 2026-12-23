import { User } from '../../entities/user.entity';
import { SYSTEM } from '../../constants/permissions';
import { lockAccess } from '../dialect';
import { seedPermissions } from './permission.seeder';
import { seedProjects } from './project.seeder';
import { run } from '../command';
import { source } from '../data-source';
import { seedRoles } from './role.seeder';
import { seedAdmin } from './admin.seeder';
import { seedSettings } from './setting.seeder';
import { seedTaskCategories } from './task-category.seeder';
void run(async () => {
  const created = await source.transaction(async (manager) => {
    await lockAccess(manager);
    const roles = await seedRoles(manager);
    const catalog = await seedPermissions(manager);
    const administrators = await seedAdmin(manager);
    const admin = await manager.findOneByOrFail(User, {
      role: { systemKey: SYSTEM, isActive: true },
      isActive: true,
    });
    const projects = await seedProjects(manager, admin.id);
    const taskCategories = await seedTaskCategories(manager, admin.id);
    return {
      roles,
      catalog,
      projects,
      taskCategories,
      administrators,
      settings: await seedSettings(manager),
    };
  });
  console.log('New records (menu metadata synchronized)', created);
});
