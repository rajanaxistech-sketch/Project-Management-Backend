import { randomUUID } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import {
  ProjectPassword as Credential,
  PasswordRecipient as Recipient,
  PasswordAudit,
} from '../entities/password.entity';
import { Create, Metadata, Query, AuditQuery } from '../validators/password.validator';
import { ApiError } from '../utils/api-error';
import { verifyPassword } from '../utils/password';
import { adminWrite } from './access.service';
import { lockActiveProjects } from './project.service';
import { findCategory, requireLink } from './password-category.service';
import { encryptCredential, decryptCredential } from './password-encryption.service';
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
function dto(a: Access, p: Credential) {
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
    canReveal: isActive && allowed('reveal'),
    canChangeStatus: allowed('change_status'),
  };
}
export async function list(a: Access, projectId: string, q: Query) {
  const [rows, total] = await credentials(projectId, q);
  return {
    total,
    data: rows.map((p, i) => ({ ...dto(a, p), srNo: (q.page - 1) * q.limit + i + 1 })),
  };
}
export async function details(a: Access, projectId: string, id: string) {
  const p = await credential(source.manager, projectId, id, 'read');
  const recipients = await source.manager.findBy(Recipient, { passwordId: p.id });
  const userMap = await resolveUsers(source.manager, [
    p.createdBy,
    p.updatedBy,
    ...recipients.map((r) => r.userId),
  ]);
  const group = (type: string) =>
    recipients
      .filter((r) => r.recipientType === type)
      .map((r) => {
        if (!r.userId) return { externalName: r.externalName };
        const user = userMap.get(r.userId.toLowerCase());
        return user
          ? { userId: r.userId, name: user.name, email: user.email }
          : { userId: r.userId };
      });
  return {
    ...dto(a, p),
    project: checkProject(a, projectId),
    comments: p.comments,
    createdBy: p.createdBy,
    createdByUser: p.createdBy ? (userMap.get(p.createdBy.toLowerCase()) ?? null) : null,
    updatedBy: p.updatedBy,
    updatedByUser: p.updatedBy ? (userMap.get(p.updatedBy.toLowerCase()) ?? null) : null,
    accessGivenTo: group('ACCESS_GIVEN_TO'),
    forwardedTo: group('FORWARDED_TO'),
  };
}
export async function users(projectId: string) {
  return (await projectUsers(source.manager, projectId).getMany()).map((u) => ({
    id: u.id,
    displayName: u.name,
  }));
}
export async function history(projectId: string, id: string | undefined, q: AuditQuery) {
  if (id) await credential(source.manager, projectId, id, 'history');
  return auditPage(projectId, id ? { ...q, passwordId: id } : q);
}
async function recipients(m: EntityManager, p: Credential, input: Metadata, createdBy: string) {
  const counts: Record<string, number> = {};
  const ids = [
    ...new Set(
      [...(input.accessGivenTo ?? []), ...(input.forwardedTo ?? [])].flatMap((r) =>
        'userId' in r ? [r.userId] : [],
      ),
    ),
  ];
  if (
    ids.length &&
    (await projectUsers(m, p.projectId).andWhere('u.id IN (:...ids)', { ids }).getMany()).length !==
      ids.length
  )
    throw new ApiError(400, 'Invalid project recipient.', 'INVALID_RECIPIENT');
  for (const key of ['accessGivenTo', 'forwardedTo'] as const) {
    const rows = input[key];
    if (!rows) continue;
    const group = {
      passwordId: p.id,
      recipientType: key === 'accessGivenTo' ? 'ACCESS_GIVEN_TO' : 'FORWARDED_TO',
    };
    await m.delete(Recipient, group);
    if (rows.length)
      await m.insert(
        Recipient,
        rows.map((r) => ({ ...group, ...r, createdBy })),
      );
    counts[key] = rows.length;
  }
  return counts;
}
type Operation =
  | { kind: 'create'; body: Create }
  | { kind: 'edit'; body: Metadata }
  | { kind: 'status'; body: { isActive: boolean } }
  | { kind: 'delete' | 'reveal'; body: { currentPassword: string } }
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
        : await credential(m, projectId, id!, op.kind === 'reveal' ? 'reveal' : 'write');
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
    if (op.kind === 'reveal' || op.kind === 'replace' || op.kind === 'delete') {
      const user = await lockAccount(m, actor);
      if (
        !user ||
        !op.body.currentPassword ||
        !(await verifyPassword(op.body.currentPassword, user.password))
      )
        throw new ApiError(403, 'Verify your login password.', 'REAUTHENTICATION_REQUIRED');
    }
    if (op.kind === 'reveal') {
      if (!p.isActive) throw new ApiError(409, 'Credential inactive.', 'PASSWORD_INACTIVE');
      const password = decryptCredential(p);
      await log('PASSWORD_REVEALED');
      return { id: p.id, password };
    }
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
      } else if (changed.length || op.body.accessGivenTo || op.body.forwardedTo) {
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
