import { EntityManager } from 'typeorm';
import { source } from '../database/data-source';
import { lockAccess } from '../database/dialect';
import { User } from '../entities/user.entity';
import { Role } from '../entities/role.entity';
import { Access, Policy } from '../interfaces/access.interface';
import { available, grants } from '../repositories/permission.repository';
import { projects } from '../repositories/project.repository';
import { SYSTEM, PROJECT_ASSIGN } from '../constants/permissions';
import { ApiError } from '../utils/api-error';
import { invalidSession } from '../constants/messages';

export function isSuper(role: Role) {
  return role.isSystemRole && role.systemKey === SYSTEM;
}
export function deny(): never {
  throw new ApiError(403, 'Access denied');
}
export async function resolveAccess(account: User, m = source.manager): Promise<Access> {
  if (!account.isActive || !account.role?.isActive) throw new ApiError(401, invalidSession);
  const isSuperAdmin = isSuper(account.role);
  const catalog = await available(m);
  const keys = isSuperAdmin ? [] : await grants(m, account.role.id);
  const permissions = catalog
    .map((p) => p.key)
    .filter((k) => isSuperAdmin || (keys.includes(k) && k !== PROJECT_ASSIGN));
  return {
    account,
    isSuperAdmin,
    catalog,
    permissions,
    projects: await projects(m, isSuperAdmin ? undefined : account.id),
  };
}
export function authorize(a: Access, p: Policy) {
  if (!p || (!p.superOnly && !p.all?.length && !p.any?.length)) deny();
  if (p.superOnly && !a.isSuperAdmin) deny();
  if (p.all?.some((k) => !a.permissions.includes(k))) deny();
  if (p.any && !p.any.some((k) => a.permissions.includes(k))) deny();
}
export function menus(a: Access, full = false) {
  type Action = { key: string; label: string; grantable?: boolean };
  type Child = { key: string; label: string; actions: Action[] };
  const roots = new Map<string, { key: string; label: string; children: Child[] }>();
  for (const p of a.catalog) {
    const granted = a.permissions.includes(p.key);
    if (!full && !granted) continue;
    const c = p.module,
      r = c.parent!;
    if (!roots.has(r.key)) roots.set(r.key, { key: r.key, label: r.label, children: [] });
    const root = roots.get(r.key)!;
    let child = root.children.find((x) => x.key === c.key);
    if (!child) {
      child = { key: c.key, label: c.label, actions: [] };
      root.children.push(child);
    }
    child.actions.push({
      key: p.key,
      label: p.label,
      ...(full ? { grantable: granted && p.key !== PROJECT_ASSIGN } : {}),
    });
  }
  return Array.from(roots.values());
}
export async function canManage(m: EntityManager, a: Access, r: Role) {
  if (a.isSuperAdmin) return true;
  return !r.isSystemRole && (await grants(m, r.id)).every((k) => a.permissions.includes(k));
}
export function adminWrite<T>(
  actor: User,
  policy: Policy | null,
  run: (m: EntityManager, a: Access) => Promise<T>,
) {
  return source.transaction(async (m) => {
    await lockAccess(m);
    const user = await m
      .createQueryBuilder(User, 'u')
      .addSelect('u.tokenVersion')
      .innerJoinAndSelect('u.role', 'role')
      .where({ id: actor.id, tokenVersion: actor.tokenVersion, isActive: true })
      .setLock('pessimistic_write')
      .getOne();
    if (!user) throw new ApiError(401, invalidSession);
    const a = await resolveAccess(user, m);
    if (policy !== null) authorize(a, policy);
    return run(m, a);
  });
}
