import { EntityManager } from 'typeorm';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Approval } from '../entities/work.entity';
import { ContentCalendar } from '../entities/content-calendar.entity';
import { DocumentFile } from '../entities/document.entity';
import { Access } from '../interfaces/access.interface';
import { ApiError } from '../utils/api-error';
import { adminWrite, deny } from './access.service';
import { project } from './project-access.service';
import { context, records, scope, requests } from '../repositories/action-tracker.repository';
import { mutate } from './action-tracker.service';
import { request } from '../validators/action-tracker.validator';
import { uuid } from '../validators/common.validator';
import { notify } from './notification.service';
import { settings } from '../config/env';
export const modules = z.enum([
  'ACTION_TRACKER',
  'CONTENT_CALENDAR',
  'DOCUMENT_LIBRARY',
  'ACTION_RETASK',
]);
type Module = z.infer<typeof modules>;
const menus = {
  ACTION_TRACKER: 'action_tracker',
  ACTION_RETASK: 'action_tracker',
  DOCUMENT_LIBRARY: 'documents',
  CONTENT_CALENDAR: 'content_calendar',
};
export const view = 'project.approvals.view';
export function visibleModules(a: Access) {
  return modules.options.filter((key) => {
    if (!a.permissions.includes('project.' + menus[key] + '.view')) return false;
    if (key.startsWith('ACTION')) {
      try {
        const c = context({ id: '', name: '' }, a);
        return key !== 'ACTION_RETASK' || c.admin || c.client;
      } catch {
        return false;
      }
    }
    return true;
  });
}
const missing = () => new ApiError(404, 'Request unavailable', 'APPROVAL_NOT_FOUND');
// Keep V5 as the sole source of truth for re-task decisions.
export function queue(m: EntityManager, a: Access, ids: string[]) {
  const allowed = visibleModules(a);
  const own =
    a.isSuperAdmin ||
    (a.account.role.seedKey !== 'client' && a.permissions.includes('project.approvals.review'))
      ? '1=1'
      : 'q.requested_by=:actor';
  const actionScope = allowed.includes('ACTION_TRACKER')
    ? scope(context({ id: '', name: '' }, a))
        .replace('a.createdBy', 'a.created_by')
        .replace('a.ownerId', 'a.owner_id')
    : '1=0';
  const sql = `(SELECT q.id,q.project_id,q.module,q.resource_id,q.request_type,q.status,q.requested_by,q.created_at,q.reviewed_by,q.reviewed_at,q.review_remarks
 FROM approval_requests q WHERE (${own}) AND (
 (q.module='ACTION_TRACKER' AND EXISTS(SELECT 1 FROM action_tracker_items a WHERE a.id=q.resource_id AND a.project_id=q.project_id AND a.deleted_at IS NULL AND ${actionScope}))
 OR (q.module='DOCUMENT_LIBRARY' AND EXISTS(SELECT 1 FROM document_files f WHERE f.id=q.resource_id AND f.project_id=q.project_id AND f.deleted_at IS NULL))
 OR (q.module='CONTENT_CALENDAR' AND EXISTS(SELECT 1 FROM content_calendars c WHERE c.id=q.resource_id AND c.project_id=q.project_id AND c.deleted_at IS NULL)))
 UNION ALL SELECT r.id,a.project_id,'ACTION_RETASK',r.action_id,'RETASK',r.status,r.requested_by,r.created_at,r.reviewed_by,COALESCE(r.reviewed_at,r.withdrawn_at),r.review_remarks
 FROM action_retask_requests r JOIN action_tracker_items a ON a.id=r.action_id WHERE a.deleted_at IS NULL AND ${actionScope} ${a.isSuperAdmin ? '' : 'AND r.requested_by=:actor'})`;
  return m
    .createQueryBuilder()
    .from(sql, 'v')
    .select('v.id', 'id')
    .addSelect('v.project_id', 'projectId')
    .addSelect('v.module', 'module')
    .addSelect('v.status', 'status')
    .addSelect('v.resource_id', 'resourceId')
    .addSelect('v.request_type', 'requestType')
    .addSelect('v.requested_by', 'requestedBy')
    .addSelect('v.created_at', 'requestedAt')
    .addSelect('v.reviewed_at', 'reviewedAt')
    .addSelect('v.reviewed_by', 'reviewedBy')
    .addSelect('v.review_remarks', 'remarks')
    .where(
      ids.length && allowed.length
        ? 'v.project_id IN (:...ids) AND v.module IN (:...allowed)'
        : '1=0',
      { ids, allowed, actor: a.account.id },
    );
}
export async function detail(m: EntityManager, a: Access, id: string) {
  const row = await queue(
    m,
    a,
    a.projects.map((p) => p.id),
  )
    .andWhere('v.id=:id', { id })
    .getRawOne();
  if (!row) throw missing();
  if (row.module === 'ACTION_RETASK') {
    const c = context(await project(a, row.projectId), a);
    const [request] = (await requests(m, c, { page: 1, limit: 1 }, id)).rows;
    return { ...row, retask: request };
  }
  return row;
}
async function version(m: EntityManager, a: Access, projectId: string, module: Module, id: string) {
  const p = await project(a, projectId);
  if (!visibleModules(a).includes(module)) deny();
  const row =
    module === 'CONTENT_CALENDAR'
      ? await m.findOneBy(ContentCalendar, { id, projectId })
      : module === 'DOCUMENT_LIBRARY'
        ? await m.findOneBy(DocumentFile, { id, projectId })
        : (await records(m, context(p, a), [id]))[0];
  if (!row) throw missing();
  return createHash('sha256').update(JSON.stringify(row)).digest('hex');
}
const base = z.strictObject({
  projectId: uuid,
  resourceId: uuid,
  requestType: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{0,63}$/),
});
export const submission = z.discriminatedUnion('module', [
  base.extend({ module: z.enum(['ACTION_TRACKER', 'CONTENT_CALENDAR', 'DOCUMENT_LIBRARY']) }),
  base.extend({ module: z.literal('ACTION_RETASK'), ...request.shape }),
]);
export async function submit(a: Access, input: z.infer<typeof submission>) {
  const { projectId, module, resourceId, requestType } = input;
  if (settings['APPROVAL_' + module + '_ENABLED'] === 'false') deny();
  const result = await adminWrite(
    a.account,
    { all: [view, 'project.approvals.submit'] },
    async (m, current) => {
      const resourceVersion = await version(m, current, projectId, module, resourceId);
      if (input.module === 'ACTION_RETASK') {
        if (!current.permissions.includes('project.action_tracker.edit')) deny();
        const row = await mutate(
          m,
          context(await project(current, projectId), current),
          resourceId,
          'request',
          { requestReason: input.requestReason, proposedChanges: input.proposedChanges },
        );
        return detail(m, current, (row as { id: string }).id);
      }
      const pair = { projectId, module, resourceId, requestType };
      if (await m.existsBy(Approval, { ...pair, status: 'PENDING' }))
        throw new ApiError(409, 'Request pending', 'APPROVAL_ALREADY_PENDING');
      const row = await m.save(Approval, {
        ...pair,
        requestedBy: current.account.id,
        resourceVersion,
      });
      return detail(m, current, row.id);
    },
  );
  await notify(
    module === 'ACTION_RETASK' ? 'retask-requested' : 'approval-requested',
    projectId,
    result.id,
  );
  return result;
}
export async function decide(
  a: Access,
  id: string,
  kind: 'approve' | 'reject' | 'withdraw',
  remarks?: string,
  reopen?: boolean,
) {
  if (kind === 'reject' && !remarks)
    throw new ApiError(422, 'Rejection remarks required', 'APPROVAL_REJECTION_REASON_REQUIRED');
  const result = await adminWrite(
    a.account,
    { all: [view, ...(kind === 'withdraw' ? [] : ['project.approvals.review'])] },
    async (m, current) => {
      const row = await detail(m, current, id);
      if (row.status !== 'PENDING')
        throw new ApiError(409, 'Already resolved', 'APPROVAL_ALREADY_REVIEWED');
      if (
        !current.isSuperAdmin &&
        kind !== 'withdraw' &&
        (current.account.role.seedKey === 'client' || row.requestedBy === current.account.id)
      )
        deny();
      if (kind === 'withdraw' && row.requestedBy !== current.account.id) deny();
      if (row.module === 'ACTION_RETASK') {
        if (
          (kind === 'withdraw' && !current.permissions.includes('project.action_tracker.edit')) ||
          (kind !== 'withdraw' && !current.isSuperAdmin)
        )
          deny();
        await mutate(m, context(await project(current, row.projectId), current), id, kind, {
          reviewRemarks: remarks,
          ...(kind === 'approve' ? { reopen } : {}),
        });
      } else {
        const entity = await m.findOneByOrFail(Approval, { id });
        if (
          kind !== 'withdraw' &&
          entity.resourceVersion !==
            (await version(m, current, row.projectId, modules.parse(row.module), row.resourceId))
        )
          throw new ApiError(409, 'Resource changed', 'APPROVAL_REVIEW_CONFLICT');
        const status =
          kind === 'approve' ? 'APPROVED' : kind === 'reject' ? 'REJECTED' : 'WITHDRAWN';
        await m.update(Approval, id, {
          status,
          reviewedAt: new Date(),
          reviewedBy: current.account.id,
          reviewRemarks: remarks,
        });
      }
      return detail(m, current, id);
    },
  );
  if (kind !== 'withdraw')
    await notify(
      result.module === 'ACTION_RETASK'
        ? kind === 'approve'
          ? 'retask-approved'
          : 'retask-rejected'
        : kind === 'approve'
          ? 'approval-approved'
          : 'approval-rejected',
      result.projectId,
      id,
      result.requestedBy,
    );
  return result;
}
