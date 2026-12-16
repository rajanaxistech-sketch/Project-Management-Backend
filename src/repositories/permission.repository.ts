import { EntityManager } from 'typeorm';
import { RolePermission } from '../entities/role-permission.entity';
import { Permission } from '../entities/permission.entity';
import { registered } from '../constants/permissions';
export async function available(m: EntityManager) {
  const rows = await m.find(Permission, {
    where: { isActive: true },
    relations: { module: { parent: true } },
    order: {
      module: { parent: { sortOrder: 'ASC' }, sortOrder: 'ASC' },
      sortOrder: 'ASC',
      key: 'ASC',
    },
  });
  return rows.filter(
    (p) => registered.has(p.key) && p.module.isActive && p.module.parent?.isActive,
  );
}
export async function grants(m: EntityManager, roleId: string) {
  const links = await m.find(RolePermission, {
    where: { roleId },
    relations: { permission: true },
  });
  return links.map((r) => r.permission.key).filter((key) => registered.has(key));
}
