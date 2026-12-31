import {
  CompanyAssignment,
  PasswordGrant,
  PasswordChallenge,
} from '../entities/access-grant.entity';
import { activeCompany } from './company.service';
import { EntityManager, IsNull } from 'typeorm';
import { source } from '../database/data-source';
import { Role } from '../entities/role.entity';
import { User } from '../entities/user.entity';
import { UserProject } from '../entities/user-project.entity';
import { Access, Policy } from '../interfaces/access.interface';
import { NewUser, UserEdit, UserQuery } from '../validators/user.validator';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
import { hashPassword } from '../utils/password';
import { publicUser } from '../utils/profile';
import { adminWrite, authorize, canManage, deny, isSuper, resolveAccess } from './access.service';
import { replaceProjects } from './project.service';
import { projects } from '../repositories/project.repository';
import { invalidate } from '../repositories/password-reset.repository';
import { scopedUsers } from '../repositories/user.repository';
import { sendEmail } from './email.service';
import { appConfig } from '../config/env';
import { SYSTEM, PROJECT_ASSIGN } from '../constants/permissions';
import { pageSize, paginate, term } from '../utils/pagination';
import { profile } from './auth.service';

export async function effective(id: string) {
  const user = await source.manager.findOne(User, { where: { id }, relations: { role: true } });
  if (!user) throw new ApiError(404, 'User not found');
  if (!user.isActive || !user.role.isActive) return { projects: [], permissions: [] };
  const { projects, permissions } = await resolveAccess(user);
  return {
    companyId: user.companyId,
    restrictProjects: user.restrictProjects,
    projects,
    permissions,
  };
}
async function validateCompany(
  m: EntityManager,
  a: Access,
  role: Role,
  companyId: string | null | undefined,
  ids?: string[],
) {
  if (role.seedKey !== 'client') {
    if (companyId)
      throw new ApiError(400, 'Company assignment requires a client', 'CLIENT_COMPANY_MISMATCH');
    return null;
  }
  if (!a.isSuperAdmin) deny();
  if (!companyId)
    throw new ApiError(400, 'Select a company for this client', 'CLIENT_COMPANY_REQUIRED');
  await activeCompany(m, companyId);
  if (ids?.some((id) => !a.projects.some((p) => p.id === id && p.companyId === companyId)))
    throw new ApiError(409, 'Project outside client company', 'CLIENT_COMPANY_MISMATCH');
  return companyId;
}
async function revoke(m: EntityManager, userId: string, actor: string, keep: string[] = []) {
  const b = m
    .createQueryBuilder()
    .update(PasswordGrant)
    .set({ revokedAt: new Date(), revokedBy: actor })
    .where({ userId, revokedAt: IsNull() });
  if (keep.length)
    b.andWhere(
      'password_id NOT IN (SELECT id FROM project_passwords WHERE project_id IN (:...keep))',
      { keep },
    );
  await b.execute();
  await m.update(
    PasswordChallenge,
    { userId, usedAt: IsNull(), invalidatedAt: IsNull() },
    { invalidatedAt: new Date() },
  );
}

async function roleFor(m: EntityManager, a: Access, id: string) {
  const role = await m.findOneBy(Role, { id, isActive: true });
  if (!role) throw new ApiError(400, 'Unknown or inactive role');
  if (!(await canManage(m, a, role))) deny();
  return role;
}
function names(input: UserEdit, u?: User) {
  const firstName = input.name ?? input.firstName ?? u?.firstName ?? '';
  const lastName = input.name ? null : input.lastName === undefined ? u?.lastName : input.lastName;
  const name = [firstName, lastName].filter(Boolean).join(' ');
  if (!name || name.length > 100) throw new ApiError(400, 'Full name must be 1 to 100 characters');
  return { name, firstName, lastName };
}
export async function create(actor: User, policy: Policy, input: NewUser) {
  const password = await hashPassword(input.password);
  const result = await adminWrite(actor, policy, async (m, a) => {
    const role = await roleFor(m, a, input.roleId);
    if (isSuper(role)) deny();
    const ids = 'projectIds' in input ? input.projectIds : undefined;
    const companyId = await validateCompany(m, a, role, input.companyId, ids);
    const fields = names(input);
    const row = await m.insert(User, {
      ...fields,
      companyId,
      restrictProjects: !!(companyId && ids),
      email: input.email,
      password,
      role,
      mobileNumber: 'mobileNumber' in input ? input.mobileNumber : undefined,
      createdBy: actor.id,
    });
    const id = row.identifiers[0].id as string;
    if (companyId)
      await m.insert(CompanyAssignment, { companyId, userId: id, createdBy: actor.id });
    if ('projectIds' in input && input.projectIds) {
      authorize(a, { superOnly: true, all: [PROJECT_ASSIGN] });
      if (isSuper(role)) deny();
      await replaceProjects(m, a, id, input.projectIds);
    }
    return publicUser(await m.findOneOrFail(User, { where: { id }, relations: { role: true } }));
  });
  void sendEmail({
    to: result.email,
    subject: 'Welcome',
    template: 'welcome',
    context: { name: result.name, loginUrl: new URL('/login', appConfig().FRONTEND_URL).href },
  }).catch((err) =>
    logger.error('USER', 'Welcome email failed', { userId: result.id, err }),
  );
  return result;
}
export async function find(a: Access, id: string) {
  const u = await scopedUsers(a).andWhere('u.id=:id', { id }).getOne();
  if (!u) throw new ApiError(404, 'User not found');
  return {
    ...publicUser(u),
    projects: await projects(
      source.manager,
      isSuper(u.role) ? undefined : u.id,
      u.role.seedKey === 'client' ? u : undefined,
    ),
  };
}
export async function list(a: Access, q: UserQuery) {
  const limit = await pageSize(q.limit);
  const query = scopedUsers(a);
  if (q.companyId) query.andWhere({ companyId: q.companyId });
  if (q.search)
    query.andWhere(
      "(LOWER(u.name) LIKE :term ESCAPE '!' OR LOWER(u.email) LIKE :term ESCAPE '!' OR u.mobileNumber LIKE :term ESCAPE '!')",
      { term: term(q.search) },
    );
  if (q.role) query.andWhere('role.name=:roleName', { roleName: q.role });
  if (q.roleId) query.andWhere('role.id=:rid', { rid: q.roleId });
  if (q.isActive !== undefined) query.andWhere('u.isActive=:active', { active: q.isActive });
  if (q.projectId)
    query.andWhere(
      '(EXISTS (SELECT 1 FROM user_projects up WHERE up.user_id=u.id AND up.project_id=:pid) OR (u.companyId=:parent AND u.restrictProjects=:off))',
      {
        pid: q.projectId,
        parent: a.projects.find((p) => p.id === q.projectId)?.companyId,
        off: false,
      },
    );
  const [rows, total] = await query
    .orderBy('u.' + q.sortBy, q.sortOrder)
    .addOrderBy('u.id', 'ASC')
    .offset((q.page - 1) * limit)
    .limit(limit)
    .getManyAndCount();
  return { data: rows.map(publicUser), pagination: paginate(q.page, limit, total) };
}
export function dropdown(a: Access) {
  return scopedUsers(a)
    .select(['u.id', 'u.name'])
    .andWhere('u.isActive=:active AND role.isActive=:active', { active: true })
    .orderBy('u.name', 'ASC')
    .getMany();
}
export async function edit(
  actor: User,
  policy: Policy,
  id: string,
  input: UserEdit,
  mode: 'edit' | 'delete' | 'profile' = 'edit',
) {
  const hash = input.newPassword ? await hashPassword(input.newPassword) : undefined;
  return adminWrite(actor, mode === 'profile' ? null : policy, async (m, a) => {
    const u = await m
      .createQueryBuilder(User, 'u')
      .innerJoinAndSelect('u.role', 'role')
      .addSelect('u.tokenVersion')
      .where({ id })
      .setLock('pessimistic_write')
      .getOne();
    if (!u) throw new ApiError(404, 'User not found');
    if (isSuper(u.role)) deny();
    if (mode === 'profile') {
      if (
        id !== actor.id ||
        Object.keys(input).some((k) => !['firstName', 'lastName', 'mobileNumber'].includes(k))
      )
        deny();
    } else if (!a.isSuperAdmin) {
      if (u.companyId || actor.id === id || !(await canManage(m, a, u.role))) deny();
      const links = await m.findBy(UserProject, { userId: id });
      if (links.some((l) => !a.projects.some((p) => p.id === l.projectId))) deny();
    }
    if (hash && id === actor.id) deny();
    const wasSuper = isSuper(u.role);
    const role = input.roleId ? await roleFor(m, a, input.roleId) : u.role;
    if (input.roleId && isSuper(role)) deny();
    const remove = mode === 'delete';
    const active = remove ? false : (input.isActive ?? u.isActive);
    if (isSuper(u.role) && u.isActive && (!active || !isSuper(role))) {
      const count = await m.countBy(User, { role: { systemKey: SYSTEM }, isActive: true });
      if (count <= 1) throw new ApiError(409, 'Keep at least one active administrator');
    }
    const previousId = u.companyId;
    const companyId =
      mode === 'profile' || remove || (!active && !input.companyId && !input.roleId)
        ? previousId
        : await validateCompany(
            m,
            a,
            role,
            input.companyId ?? (role.seedKey === 'client' ? previousId : null),
            input.projectIds,
          );
    if (companyId !== previousId) {
      await m.delete(UserProject, { userId: id });
      await m.insert(CompanyAssignment, { userId: id, previousId, companyId, createdBy: actor.id });
      u.companyId = companyId;
      u.restrictProjects = false;
    }
    if (input.projectIds && companyId) u.restrictProjects = true;
    const email = input.email ?? u.email;
    if (companyId !== previousId || remove || !active || role.id !== u.role.id)
      await revoke(m, id, actor.id);
    else if (input.projectIds) await revoke(m, id, actor.id, input.projectIds);
    else if (hash || email !== u.email)
      await m.update(
        PasswordChallenge,
        { userId: id, usedAt: IsNull() },
        { invalidatedAt: new Date() },
      );

    if (
      companyId !== previousId ||
      remove ||
      hash ||
      email !== u.email ||
      role.id !== u.role.id ||
      active !== u.isActive
    ) {
      u.tokenVersion++;
      await invalidate(m, id);
    }
    if (hash) u.password = hash;
    Object.assign(u, names(input, u), { email, role, isActive: active, updatedBy: actor.id });
    if (input.mobileNumber !== undefined) Object.assign(u, { mobileNumber: input.mobileNumber });
    if (remove || (isSuper(role) && !wasSuper)) await m.delete(UserProject, { userId: id });
    if (remove) u.deletedAt = new Date();
    if (input.projectIds) {
      if (isSuper(role)) deny();
      const result = await replaceProjects(m, a, id, input.projectIds);
      await m.save(u);
      return result;
    }
    await m.save(u);
    if (remove || hash) return null;
    return mode === 'profile' ? profile(await resolveAccess(u, m)) : publicUser(u);
  });
}
