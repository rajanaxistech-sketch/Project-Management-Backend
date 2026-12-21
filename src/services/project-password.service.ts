import { randomUUID } from 'node:crypto';
import { PasswordGrant, PasswordChallenge } from '../entities/access-grant.entity';
import { EntityManager, In, IsNull } from 'typeorm';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import { ProjectPassword as Credential, PasswordAudit } from '../entities/password.entity';
import { Create, Metadata, Query, AuditQuery } from '../validators/password.validator';
import { ApiError } from '../utils/api-error';
import { verifyPassword } from '../utils/password';
import { adminWrite } from './access.service';
import { lockActiveProjects } from './project.service';
import { findCategory, requireLink } from './password-category.service';
import { encryptCredential } from './password-encryption.service';
import { lockAccount } from '../repositories/user.repository';
import {
  credential,
  credentials,
  projectUsers,
  auditPage,
  resolveUsers,
} from '../repositories/password.repository';

export const menu = 'project.passwords.';
export function checkProject(a: Access, projectId: string) {
  const project = a.projects.find((p) => p.id === projectId);
  if (!project) throw new ApiError(403, 'Project access denied.', 'PROJECT_ACCESS_DENIED');
  return project;
}
export function manager(a: Access) {
  return a.isSuperAdmin || a.permissions.includes(menu + 'manage_access');
}
export function hasImplicitAccess(a: Access) {
  return manager(a) || a.account.role.seedKey === 'client';
}
export async function requireGrant(m: EntityManager, a: Access, passwordId: string) {
  const grant = await m.findOneBy(PasswordGrant, {
    passwordId,
    userId: a.account.id,
    revokedAt: IsNull(),
  });
  if (grant) return grant;
  if (hasImplicitAccess(a)) {
    const id = randomUUID();
    await m.insert(PasswordGrant, {
      id,
      passwordId,
      userId: a.account.id,
      createdBy: a.account.id,
    });
    return m.findOneByOrFail(PasswordGrant, { id });
  }
  throw new ApiError(403, 'Credential access denied', 'PASSWORD_ACCESS_DENIED');
}
function dto(a: Access, p: Credential, granted: boolean) {
  const {
    id,
    projectId,
    username,
    accessAs,
    twoFactorStatus,
    isActive,
    createdAt,
    updatedAt,
    passwordUpdatedAt,
  } = p;
  const allowed = (key: string) => a.permissions.includes(menu + key);
  return {
    id,
    projectId,
    username,
    accessAs,
    twoFactorStatus,
    isActive,
    createdAt,
    updatedAt,
    passwordUpdatedAt,
    category: {
      id: p.categoryId,
      name: p.category.name,
      link: p.category.link,
      requiresLinkSetup: !p.category.link,
    },
    passwordMasked: '********',
    canEdit: allowed('edit'),
    canDelete: allowed('delete'),
    canReveal: (granted || hasImplicitAccess(a)) && isActive && allowed('reveal'),
    canChangeStatus: allowed('change_status'),
  };
}
export async function list(a: Access, projectId: string, q: Query) {
  const implicit = hasImplicitAccess(a);
  const [rows, total] = await credentials(projectId, q, implicit ? undefined : a.account.id);
  const grants = rows.length
    ? await source.manager.findBy(PasswordGrant, {
        passwordId: In(rows.map((r) => r.id)),
        revokedAt: IsNull(),
        ...(!implicit ? { userId: a.account.id } : {}),
      })
    : [];
  return {
    total,
    data: rows.map((p, i) => ({
      ...dto(
        a,
        p,
        grants.some((g) => g.passwordId === p.id && g.userId === a.account.id),
      ),
      accessGivenTo: grants.filter((g) => g.passwordId === p.id).map((g) => ({ userId: g.userId })),
      srNo: (q.page - 1) * q.limit + i + 1,
    })),
  };
}
export async function details(a: Access, projectId: string, id: string) {
  const implicit = hasImplicitAccess(a);
  if (!implicit) await requireGrant(source.manager, a, id);
  const p = await credential(source.manager, projectId, id, 'read');
  const recipients = await source.manager.findBy(PasswordGrant, {
    passwordId: id,
    revokedAt: IsNull(),
    ...(!implicit ? { userId: a.account.id } : {}),
  });
  const userMap = await resolveUsers(source.manager, [
    p.createdBy,
    p.updatedBy,
    ...recipients.map((r) => r.userId),
  ]);
  return {
    ...dto(
      a,
      p,
      recipients.some((g) => g.userId === a.account.id),
    ),
    project: checkProject(a, projectId),
    comments: p.comments,
    createdBy: p.createdBy,
    createdByUser:
      manager(a) && p.createdBy ? (userMap.get(p.createdBy.toLowerCase()) ?? null) : null,
    updatedBy: p.updatedBy,
    updatedByUser:
      manager(a) && p.updatedBy ? (userMap.get(p.updatedBy.toLowerCase()) ?? null) : null,
    accessGivenTo: recipients.map((r) => ({ userId: r.userId, name: userMap.get(r.userId)?.name })),
  };
}
export async function users(projectId: string) {
  return (await projectUsers(source.manager, projectId).getMany()).map((u) => ({
    id: u.id,
    displayName: u.name,
  }));
}
export async function history(a: Access, projectId: string, id: string | undefined, q: AuditQuery) {
  if (id && !manager(a)) await requireGrant(source.manager, a, id);
  if (id) await credential(source.manager, projectId, id, 'history');
  return auditPage(
    projectId,
    id ? { ...q, passwordId: id } : q,
    manager(a) ? undefined : a.account.id,
  );
}
async function recipients(m: EntityManager, p: Credential, input: Metadata, createdBy: string) {
  if (!input.accessGivenTo) return {};
  const ids = input.accessGivenTo.map((r) => r.userId);
  if (
    ids.length &&
    (await projectUsers(m, p.projectId).andWhere('u.id IN (:...ids)', { ids }).getCount()) !==
      ids.length
  )
    throw new ApiError(400, 'Invalid project recipient', 'INVALID_ACCESS_RECIPIENT');
  const passwordId = p.id,
    old = await m.findBy(PasswordGrant, { passwordId, revokedAt: IsNull() });
  const removed = old.filter((g) => !ids.includes(g.userId)).map((g) => g.id);
  if (removed.length) {
    await m.update(
      PasswordGrant,
      { id: In(removed) },
      { revokedBy: createdBy, revokedAt: new Date() },
    );
    await m.update(
      PasswordChallenge,
      { grantId: In(removed), usedAt: IsNull() },
      { invalidatedAt: new Date() },
    );
  }
  const added = ids.filter((id) => !old.some((g) => g.userId === id));
  if (added.length)
    await m.insert(
      PasswordGrant,
      added.map((userId) => ({ passwordId, userId, createdBy })),
    );
  return { accessGivenTo: ids.length } as Record<string, number>;
}
type Operation =
  | { kind: 'create'; body: Create }
  | { kind: 'edit'; body: Metadata }
  | { kind: 'status'; body: { isActive: boolean } }
  | { kind: 'delete'; body: { currentPassword: string } }
  | { kind: 'replace'; body: { currentPassword: string; newPassword: string } };
export function write(
  a: Access,
  policy: Policy,
  projectId: string,
  id: string | undefined,
  op: Operation,
) {
  return adminWrite(a.account, policy, async (m, current) => {
    if (!current.isSuperAdmin) checkProject(current, projectId);
    await lockActiveProjects(m, [projectId]);
    checkProject(current, projectId);
    const actor = a.account.id;
    const categoryId = op.kind === 'create' || op.kind === 'edit' ? op.body.categoryId : undefined;
    const category = categoryId ? await findCategory(m, projectId, categoryId, true) : undefined;
    if (category) {
      if (!category.isActive)
        throw new ApiError(409, 'Category inactive.', 'PASSWORD_CATEGORY_INACTIVE');
    }
    const p =
      op.kind === 'create'
        ? m.create(Credential, { id: randomUUID(), projectId, createdBy: actor, isActive: true })
        : await credential(m, projectId, id!, 'write');
    if (op.kind !== 'create' && !manager(current)) await requireGrant(m, current, p.id);
    if ((op.kind === 'create' || op.kind === 'edit') && op.body.accessGivenTo && !manager(current))
      throw new ApiError(403, 'Access manager required', 'PASSWORD_ACCESS_DENIED');
    if (category && category.id !== p.categoryId) requireLink(category);
    const log = (action: string, changedFields: string[] = [], counts?: Record<string, number>) =>
      m.insert(PasswordAudit, {
        action,
        projectId,
        passwordId: p.id,
        createdBy: actor,
        changedFields,
        counts,
      });
    if (op.kind === 'replace' || op.kind === 'delete') {
      const user = await lockAccount(m, actor);
      if (
        !user ||
        !op.body.currentPassword ||
        !(await verifyPassword(op.body.currentPassword, user.password))
      )
        throw new ApiError(403, 'Verify your login password.', 'REAUTHENTICATION_REQUIRED');
    }
    if (['replace', 'delete', 'status'].includes(op.kind))
      await m.update(
        PasswordChallenge,
        { passwordId: p.id, usedAt: IsNull() },
        { invalidatedAt: new Date() },
      );
    if (op.kind === 'create' || op.kind === 'edit') {
      const { username, accessAs, comments, twoFactorStatus } = op.body;
      const fields = { username, categoryId, accessAs, comments, twoFactorStatus };
      const changed = Object.entries(fields)
        .filter(([key, v]) => v !== undefined && v !== p[key as keyof typeof fields])
        .map(([key]) => key);
      if (op.kind === 'create') {
        await m.insert(Credential, {
          id: p.id,
          projectId,
          createdBy: actor,
          ...fields,
          ...(await encryptCredential(m, p, op.body.password)),
          passwordUpdatedAt: new Date(),
        });
        await log('PASSWORD_CREATED', changed);
      } else if (changed.length || op.body.accessGivenTo) {
        await m.update(Credential, { id: p.id, projectId }, { ...fields, updatedBy: actor });
        if (changed.length) await log('PASSWORD_METADATA_UPDATED', changed);
        if (changed.includes('categoryId')) await log('PASSWORD_CATEGORY_CHANGED', ['categoryId']);
      }
      const counts = await recipients(m, p, op.body, actor);
      if (Object.keys(counts).length)
        await log('PASSWORD_RECIPIENTS_UPDATED', Object.keys(counts), counts);
    } else if (op.kind === 'replace') {
      await m.update(
        Credential,
        { id: p.id, projectId },
        {
          ...(await encryptCredential(m, p, op.body.newPassword)),
          passwordUpdatedAt: new Date(),
          updatedBy: actor,
        },
      );
      await log('PASSWORD_CHANGED', ['passwordUpdatedAt']);
    } else if (op.kind === 'delete') {
      await m.update(
        Credential,
        { id: p.id, projectId },
        { deletedBy: actor, deletedAt: new Date(), updatedBy: actor },
      );
      await log('PASSWORD_DELETED', ['deletedAt']);
    } else if (op.kind === 'status' && op.body.isActive !== p.isActive) {
      await m.update(
        Credential,
        { id: p.id, projectId },
        { isActive: op.body.isActive, updatedBy: actor },
      );
      await log(op.body.isActive ? 'PASSWORD_ACTIVATED' : 'PASSWORD_DEACTIVATED', ['isActive']);
    }
    return { id: p.id };
  });
}
