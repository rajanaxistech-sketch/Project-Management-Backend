import { EntityManager, Like } from 'typeorm';
import { catalog, SYSTEM, actionTrackerKey } from '../../constants/permissions';
import { MenuModule } from '../../entities/module.entity';
import { Permission } from '../../entities/permission.entity';
import { RolePermission } from '../../entities/role-permission.entity';
import { Role } from '../../entities/role.entity';
export async function seedPermissions(m: EntityManager) {
  const role = await m.findOneByOrFail(Role, { systemKey: SYSTEM, isActive: true });
  await m.update(MenuModule, { key: 'project.tasks', isActive: true }, { isActive: false });
  await m.update(Permission, { key: Like('project.tasks.%'), isActive: true }, { isActive: false });
  let count = 0;
  async function menu(
    item: Pick<MenuModule, 'key' | 'label' | 'icon' | 'routePath' | 'dataScope'>,
    sortOrder: number,
    parent?: MenuModule,
  ) {
    const { key, label, icon, routePath, dataScope } = item;
    const existing = await m.findOneBy(MenuModule, { key });
    if (!existing) count++;
    return m.save(MenuModule, {
      ...existing,
      ...(key === actionTrackerKey ? { isActive: true } : {}),
      key,
      label,
      icon,
      routePath,
      dataScope,
      sortOrder,
      parent,
    });
  }
  for (const [i, root] of catalog.entries()) {
    const parent = await menu(root, i);
    for (const [j, child] of root.children.entries()) {
      const module = await menu(child, j, parent);
      for (const [sortOrder, action] of child.actions.entries()) {
        const key = child.key + '.' + action;
        let p = await m.findOneBy(Permission, { key });
        if (!p) {
          p = await m.save(Permission, {
            key,
            action,
            label: action
              .split('_')
              .map((s) => s[0].toUpperCase() + s.slice(1))
              .join(' '),
            sortOrder,
            module,
          });
          count++;
        }
        if (child.key === actionTrackerKey && !p.isActive)
          await m.update(Permission, p.id, { isActive: true });
        const pair = { roleId: role.id, permissionId: p.id };
        if (!(await m.existsBy(RolePermission, pair))) {
          await m.insert(RolePermission, pair);
          count++;
        }
      }
    }
  }
  return count;
}
