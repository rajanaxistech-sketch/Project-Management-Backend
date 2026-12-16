import { EntityManager } from 'typeorm';
import { catalog, SYSTEM } from '../../constants/permissions';
import { MenuModule } from '../../entities/module.entity';
import { Permission } from '../../entities/permission.entity';
import { RolePermission } from '../../entities/role-permission.entity';
import { Role } from '../../entities/role.entity';
export async function seedPermissions(m: EntityManager) {
  const role = await m.findOneByOrFail(Role, { systemKey: SYSTEM, isActive: true });
  let count = 0;
  async function menu(key: string, label: string, sortOrder: number, parent?: MenuModule) {
    const existing = await m.findOneBy(MenuModule, { key });
    if (existing) return existing;
    count++;
    return m.save(MenuModule, { key, label, sortOrder, parent });
  }
  for (const [i, root] of catalog.entries()) {
    const parent = await menu(root.key, root.label, i);
    for (const [j, child] of root.children.entries()) {
      const module = await menu(child.key, child.label, j, parent);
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
