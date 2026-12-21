import { PasswordChallenge } from '../entities/access-grant.entity';
import { In } from 'typeorm';
import { source } from '../database/data-source';
import { Role } from '../entities/role.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { PasswordReset } from '../entities/password-reset.entity';
import { User } from '../entities/user.entity';
import { Access, Policy } from '../interfaces/access.interface';
import { grants } from '../repositories/permission.repository';
import { findRole, describe } from '../repositories/role.repository';
import { adminWrite, canManage, deny } from './access.service';
import { ApiError } from '../utils/api-error';
import { PROJECT_ASSIGN, registered } from '../constants/permissions';
export async function dropdown(a: Access) {
  const roles = await source.manager.find(Role, {
    where: { isActive: true },
    order: { name: 'ASC' },
  });
  if (a.isSuperAdmin)
    return roles
      .filter((r) => !r.isSystemRole)
      .map(({ id, name, seedKey, isSystemRole }) => ({ id, name, seedKey, isSystemRole }));
  const links = await source.manager.find(RolePermission, { relations: { permission: true } });
  const blocked = new Set(
    links
      .filter((l) => registered.has(l.permission.key) && !a.permissions.includes(l.permission.key))
      .map((l) => l.roleId),
  );
  return roles
    .filter((r) => !r.isSystemRole && !blocked.has(r.id))
    .map(({ id, name, seedKey, isSystemRole }) => ({ id, name, seedKey, isSystemRole }));
}
export async function permissions(id: string) {
  await findRole(id);
  return grants(source.manager, id);
}
interface Change {
  name?: string;
  description?: string;
  isActive?: boolean;
  permissionKeys?: string[];
}
export function change(
  actor: User,
  policy: Policy,
  id: string | undefined,
  input: Change,
  remove = false,
) {
  return adminWrite(actor, policy, async (m, a) => {
    const role = id ? await findRole(id, m) : m.create(Role, { createdBy: actor.id });
    if (id && (role.isSystemRole || role.id === actor.role.id || !(await canManage(m, a, role))))
      deny();
    if (remove) {
      if (await m.countBy(User, { role: { id: role.id } }))
        throw new ApiError(409, 'Role is assigned to users');
      await m.delete(RolePermission, { roleId: role.id });
      await m.update(Role, role.id, {
        updatedBy: actor.id,
        isActive: false,
        deletedAt: new Date(),
      });
      return null;
    }
    if (input.name) {
      const duplicate = await m
        .createQueryBuilder(Role, 'r')
        .withDeleted()
        .where('LOWER(r.name)=LOWER(:name)', { name: input.name })
        .getOne();
      if (duplicate && duplicate.id !== id) throw new ApiError(409, 'Role name already exists');
      role.name = input.name;
    }
    if (input.description !== undefined) role.description = input.description;
    if (
      input.isActive === false ||
      (input.permissionKeys &&
        (!input.permissionKeys.includes('project.passwords.view') ||
          !input.permissionKeys.includes('project.passwords.reveal')))
    ) {
      await m
        .createQueryBuilder()
        .update(PasswordChallenge)
        .set({ invalidatedAt: new Date() })
        .where(
          'used_at IS NULL AND invalidated_at IS NULL AND user_id IN (SELECT id FROM users WHERE role_id=:id)',
          { id: role.id },
        )
        .execute();
    }
    if (input.isActive === false && role.isActive) {
      await m.increment(User, { role: { id: role.id } }, 'tokenVersion', 1);
      await m
        .createQueryBuilder()
        .update(PasswordReset)
        .set({ usedAt: new Date() })
        .where('used_at IS NULL AND user_id IN (SELECT id FROM users WHERE role_id=:roleId)', {
          roleId: role.id,
        })
        .execute();
    }
    role.isActive = input.isActive ?? role.isActive ?? true;
    role.updatedBy = actor.id;
    await m.save(role);
    if (input.permissionKeys) {
      const keys = input.permissionKeys;
      const selected = a.catalog.filter((p) => keys.includes(p.key));
      if (selected.length !== keys.length) throw new ApiError(400, 'Unknown permission');
      if (
        keys.some(
          (k) =>
            k === PROJECT_ASSIGN || k === 'settings.companies.view' || !a.permissions.includes(k),
        )
      )
        deny();
      const current = await m.findBy(RolePermission, { roleId: role.id });
      const removed = current.filter((x) => !selected.some((p) => p.id === x.permissionId));
      if (removed.length)
        await m.delete(RolePermission, {
          roleId: role.id,
          permissionId: In(removed.map((x) => x.permissionId)),
        });
      for (const p of selected)
        if (!current.some((x) => x.permissionId === p.id))
          await m.insert(RolePermission, {
            roleId: role.id,
            permissionId: p.id,
            createdBy: actor.id,
          });
      await m.update(Role, role.id, { updatedBy: actor.id });
      return keys;
    }
    return describe(await findRole(role.id, m), m);
  });
}
