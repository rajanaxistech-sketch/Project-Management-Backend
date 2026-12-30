import { createHash, randomUUID } from 'node:crypto';
import { EntityManager, In } from 'typeorm';
import { z } from 'zod';
import { User } from '../entities/user.entity';
import {
  ActionActivity,
  ActionRetaskRequest as Retask,
  ActionTrackerItem as Item,
  ActionTrackerSetting as Setting,
  ActionTrackerUpdate as Update,
} from '../entities/action-tracker.entity';
import { normalize, Source, Status } from '../constants/action-tracker';
import * as repo from '../repositories/action-tracker.repository';
import { minAllowedDueDate } from '../utils/action-tracker-flag';
import { ApiError } from '../utils/api-error';
import * as v from '../validators/action-tracker.validator';
type Context = repo.Context;
async function requireOwner(m: EntityManager, c: Context, id: string, tracker = false) {
  if (tracker && id === c.user) return;
  if ((await repo.owners(m, c.project.id)).some((u) => u.id === id)) {
    if (!tracker && (await m.existsBy(User, { id, role: { seedKey: 'client' } })))
      throw new ApiError(400, 'Choose an eligible employee.', 'ASSIGNEE_NOT_ELIGIBLE');
    return;
  }
  if (tracker)
    throw new ApiError(
      400,
      'Choose an active tracker owner in this project.',
      'INVALID_TRACKER_OWNER',
    );
  const user = await m.findOneBy(User, { id });
  if (!user) throw new ApiError(400, 'Unknown user.', 'ASSIGNEE_NOT_FOUND');
  if (!user.isActive) throw new ApiError(400, 'Inactive user.', 'ASSIGNEE_INACTIVE');
  if (!(await m.existsBy('UserProject', { projectId: c.project.id, userId: id })))
    throw new ApiError(400, 'User outside project.', 'ASSIGNEE_NOT_IN_PROJECT');
  throw new ApiError(400, 'Choose an eligible project member.', 'ASSIGNEE_NOT_ELIGIBLE');
}
export async function configure(m: EntityManager, c: Context, input: z.infer<typeof v.settings>) {
  await requireOwner(m, c, input.trackerOwnerId, true);
  const projectId = c.project.id;
  if (await m.existsBy(Setting, { projectId }))
    await m.update(Setting, { projectId }, { ...input, updatedBy: c.user });
  else await m.insert(Setting, { ...input, projectId, createdBy: c.user });
  return repo.settings(m, c.project);
}
export function identity(x: Pick<v.Input, 'action' | 'assignedTo' | 'dateRaised' | 'dueDate'>) {
  return createHash('sha256')
    .update(JSON.stringify([normalize(x.action), x.assignedTo ?? null, x.dateRaised, x.dueDate]))
    .digest('hex');
}
// Called under project-access.write's transaction and project lock. Include deleted
// records and reserve every explicit reference before allocating any blank ones.
export async function insert(m: EntityManager, c: Context, inputs: v.Input[], source: Source) {
  if (!m.queryRunner?.isTransactionActive)
    throw Error('Reference allocation requires a project write transaction.');
  const projectId = c.project.id;
  const ids = [...new Set(inputs.flatMap((x) => (x.taskCategoryId ? [x.taskCategoryId] : [])))];
  const categories = await repo.categoryMap(m, projectId, ids);
  for (const id of ids) requireCategory(categories.get(id));
  const reserved = new Set(inputs.map((i) => i.referenceNo).filter(Boolean));
  const missing = inputs.length - reserved.size;
  const available: string[] = [];
  if (missing) {
    let n = await m.count(Item, { where: { projectId }, withDeleted: true });
    while (available.length < missing) {
      const candidates = Array.from(
        { length: Math.max(32, missing) },
        () => 'ACT-' + String(++n).padStart(4, '0'),
      );
      const taken = await m.find(Item, {
        select: { referenceNo: true },
        where: { projectId, referenceNo: In(candidates) },
        withDeleted: true,
      });
      for (const row of taken) reserved.add(row.referenceNo);
      available.push(...candidates.filter((ref) => !reserved.has(ref)));
    }
  }
  const updates: Pick<Update, 'actionId' | 'notes' | 'createdBy'>[] = [];
  const now = new Date();
  let next = 0;
  const rows = inputs.map(({ notes, referenceNo, assignedTo, ...data }) => {
    const id = randomUUID();
    if (notes) updates.push({ actionId: id, notes, createdBy: c.user });
    const est = normalizeEstimation(data);
    return {
      ...data,
      ...est,
      ownerId: assignedTo ?? null,
      origin: c.client ? 'CLIENT' : 'INTERNAL',
      ...(assignedTo ? { assignedAt: now, firstAssignedAt: now, assignedBy: c.user } : {}),
      id,
      referenceNo: referenceNo ?? available[next++],
      projectId,
      identityHash: identity({ ...data, assignedTo }),
      createdBy: c.user,
      source,
      completedAt: source === Source.MANUAL && data.status === Status.COMPLETED ? new Date() : null,
    };
  });
  for (let i = 0; i < rows.length; i += 50) await m.insert(Item, rows.slice(i, i + 50));
  for (let i = 0; i < updates.length; i += 250) await m.insert(Update, updates.slice(i, i + 250));

  const events = rows.flatMap((r, i) => {
    const event = (eventType: string, newValues?: object) => ({
      projectId,
      actionId: r.id,
      createdBy: c.user,
      eventType,
      newValues,
    });
    return [
      ...(inputs[i].notes ? [{ ...event('UPDATE_ADDED'), noteVisibility: 'INTERNAL' }] : []),
      ...(r.taskCategoryId
        ? [event('ACTION_CATEGORY_ASSIGNED', { taskCategory: categories.get(r.taskCategoryId) })]
        : []),
      event(source === Source.EXCEL ? 'ACTION_IMPORTED' : 'ACTION_CREATED'),
      ...(r.ownerId
        ? [
            event('ACTION_ASSIGNED', {
              assignedTo: r.ownerId,
              estimatedHours: r.estimatedHours,
              dueDate: r.dueDate,
              priority: r.priority,
            }),
          ]
        : []),
    ];
  });
  for (let i = 0; i < events.length; i += 150)
    await m.insert(ActionActivity, events.slice(i, i + 150));
  return rows;
}
function reject(code: string, message: string, status = 400): never {
  throw new ApiError(status, message, code);
}
function requireCategory(category: { isActive: boolean } | undefined, approval = false) {
  if (!category)
    reject(
      'TASK_CATEGORY_NOT_FOUND',
      'Task category is unavailable in this project.',
      approval ? 409 : 404,
    );
  if (!category.isActive) reject('TASK_CATEGORY_INACTIVE', 'Choose an active task category.', 409);
}
function normalizeEstimation(a: {
  estimatedHours?: number | null;
  estimatedMinutes?: number | null;
}) {
  if (a.estimatedMinutes !== undefined) {
    if (a.estimatedMinutes === null || a.estimatedMinutes <= 0) {
      return { estimatedMinutes: undefined, estimatedHours: undefined };
    }
    const mins = Math.round(a.estimatedMinutes);
    return {
      estimatedMinutes: mins,
      estimatedHours: Number((mins / 60).toFixed(2)),
    };
  }
  if (a.estimatedHours !== undefined) {
    if (a.estimatedHours === null || a.estimatedHours <= 0) {
      return { estimatedMinutes: undefined, estimatedHours: undefined };
    }
    const hrs = a.estimatedHours;
    return {
      estimatedHours: hrs,
      estimatedMinutes: Math.round(hrs * 60),
    };
  }
  return {};
}
function validateFields(
  a: {
    dueDate?: string | null;
    dateRaised: string;
    priority?: string | null;
    estimatedHours?: number | null;
    estimatedMinutes?: number | null;
  },
  assigned: boolean,
) {
  if (a.dueDate && a.dueDate < minAllowedDueDate(a.dateRaised))
    reject('INVALID_DUE_DATE', 'Due date cannot be more than 14 days before date raised.');
  if (assigned) {
    const hasHours = a.estimatedHours !== null && a.estimatedHours !== undefined;
    const hasMinutes = a.estimatedMinutes !== null && a.estimatedMinutes !== undefined;
    if (!hasHours && !hasMinutes)
      reject('ESTIMATED_HOURS_REQUIRED', 'Estimated hours are required.');
    if (!a.priority) reject('PRIORITY_REQUIRED', 'Priority is required.');
    if (!a.dueDate) reject('DUE_DATE_REQUIRED', 'Due date is required.');
  }
}
export async function create(m: EntityManager, c: Context, input: z.infer<typeof v.createSchema>) {
  if (
    c.client &&
    (input.assignedTo ||
      input.estimatedHours !== undefined ||
      input.estimatedMinutes !== undefined)
  )
    reject('ACTION_ASSIGNMENT_RESTRICTED', 'Clients cannot assign actions.', 403);
  if (
    !c.manager &&
    ((input.assignedTo && input.assignedTo !== c.user) ||
      ((input.estimatedHours !== undefined || input.estimatedMinutes !== undefined) &&
        input.assignedTo !== c.user))
  )
    reject(
      'ACTION_ASSIGNMENT_RESTRICTED',
      'Only managers can assign work to other employees.',
      403,
    );
  const row = {
    ...input,
    ...normalizeEstimation(input),
    dateRaised: c.day,
    status: Status.NOT_STARTED,
    person: null,
    businessUnit: null,
  };
  validateFields(row, !!row.assignedTo);
  if (row.estimatedHours === 0) row.estimatedHours = undefined;
  if (row.estimatedMinutes === 0) row.estimatedMinutes = undefined;
  if (row.assignedTo) await requireOwner(m, c, row.assignedTo);
  const [saved] = await insert(m, c, [row], Source.MANUAL);
  return repo.details(m, c, saved.id);
}
type Patch = Partial<
  z.infer<typeof v.createSchema> &
    z.infer<typeof v.update> &
    z.infer<typeof v.request> & {
      status: Status;
      reason: string;
      reviewRemarks: string;
      reopen: boolean;
    }
>;
export type Operation =
  | 'edit'
  | 'delete'
  | 'assign'
  | 'status'
  | 'estimation'
  | 'due'
  | 'reopen'
  | 'request'
  | 'approve'
  | 'reject'
  | 'withdraw'
  | 'update';
function snapshot(a: Item) {
  const { action, priority, dueDate, whyItMatters, driveLink } = a;
  return { action, priority, dueDate, whyItMatters, driveLink, taskCategoryId: a.taskCategoryId };
}
export async function mutate(
  m: EntityManager,
  c: Context,
  id: string,
  kind: Operation,
  input: Patch,
  bulk = false,
) {
  const now = new Date(),
    projectId = c.project.id,
    user = c.user;
  const decision = ['approve', 'reject', 'withdraw'].includes(kind);
  const request = decision
    ? (await repo.requests(m, c, { page: 1, limit: 1 }, id, true)).rows[0]
    : undefined;
  const actionId = request?.actionId ?? id;
  const [a] = await repo.records(m, c, [actionId]);
  const event = (
    eventType: string,
    newValues?: object,
    oldValues?: object,
    noteVisibility?: string,
  ) =>
    m.insert(ActionActivity, {
      actionId,
      projectId,
      createdBy: user,
      eventType,
      newValues,
      oldValues,
      noteVisibility,
    });
  const close = async (reason: string) => {
    const result = await m.update(
      Retask,
      { actionId, status: 'PENDING' },
      { status: 'REJECTED', reviewedAt: now, reviewedBy: user, reviewRemarks: reason },
    );
    if (result.affected) await event('RETASK_REJECTED', { reason });
  };
  const previous = repo.previouslyAssigned(a);
  if (c.client && kind === 'edit' && previous)
    reject('RETASK_APPROVAL_REQUIRED', 'Request a change to assigned work.', 403);
  if (c.client && (bulk || !['edit', 'delete', 'request', 'withdraw', 'update'].includes(kind)))
    reject('ACTION_EDIT_RESTRICTED', 'Client action restricted.', 403);
  if (!c.manager && !c.client && kind === 'edit' && a.createdBy !== user)
    reject('ACTION_EDIT_RESTRICTED', 'Only the creator can edit this action.', 403);
  if (
    !c.manager &&
    kind === 'edit' &&
    (input.assignedTo !== undefined ||
      input.estimatedHours !== undefined ||
      input.estimatedMinutes !== undefined)
  )
    reject(
      'ACTION_ASSIGNMENT_RESTRICTED',
      'Only managers can edit assignment or estimated hours.',
      403,
    );
  if (!c.manager && !(c.client && (kind === 'request' || kind === 'withdraw'))) {
    if (bulk) reject('ACTION_EDIT_RESTRICTED', 'Bulk management requires manager access.', 403);
    if (kind === 'delete' && previous)
      reject(
        'ASSIGNED_ACTION_DELETE_RESTRICTED',
        'Only managers can delete an assigned action.',
        403,
      );
    if (!['edit', 'status', 'update', 'delete'].includes(kind))
      reject('ACTION_EDIT_RESTRICTED', 'Employee access is limited to own task updates.', 403);
  }
  if (kind === 'delete') {
    await close('Action deleted.');
    await m.update(Item, actionId, { deletedAt: now, deletedBy: user, updatedBy: user });
    await event('ACTION_DELETED');
    return { deletedCount: 1 };
  }
  const requested = (request?.proposedChanges as { taskCategoryId?: string | null } | undefined)
    ?.taskCategoryId;
  const target = request
    ? requested
    : kind === 'request'
      ? input.proposedChanges?.taskCategoryId
      : input.taskCategoryId;
  const changing = target !== undefined && target !== a.taskCategoryId;
  const ids =
    changing || kind === 'request'
      ? [a.taskCategoryId, target].filter((id): id is string => !!id)
      : [];
  const categories = await repo.categoryMap(m, projectId, ids);
  const before = { taskCategory: categories.get(a.taskCategoryId ?? '') ?? null };
  const after = { taskCategory: categories.get(target ?? '') ?? null };
  if (changing && target && kind !== 'reject' && kind !== 'withdraw')
    requireCategory(categories.get(target), kind === 'approve');
  if (kind === 'request') {
    if (!c.client)
      reject('ACTION_EDIT_RESTRICTED', 'Only the submitting client may request changes.', 403);
    if (!previous || a.status === Status.CANCELLED)
      reject('ACTION_NOT_ASSIGNED', 'An assigned, non-cancelled action is required.', 409);
    if (await m.existsBy(Retask, { actionId, status: 'PENDING' }))
      reject('RETASK_ALREADY_PENDING', 'A request is already pending.', 409);
    const originalData = { ...snapshot(a), ...before };
    const proposedChanges = Object.fromEntries(
      Object.entries(input.proposedChanges!).filter(
        ([k, val]) => originalData[k as keyof typeof originalData] !== val,
      ),
    );
    if (!Object.keys(proposedChanges).length)
      reject('RETASK_NO_CHANGES', 'Propose at least one change.');
    const proposed = { ...a, ...proposedChanges };
    validateFields(proposed, false);
    if (a.ownerId && (!proposed.dueDate || !proposed.priority))
      reject('RETASK_INVALID_CHANGES', 'Assigned work must retain priority and due date.');
    const saved = await m.save(Retask, {
      actionId,
      requestedBy: user,
      requestReason: input.requestReason,
      originalData,
      proposedChanges,
      actionVersion: a.version,
    });
    await event(
      'RETASK_REQUESTED',
      { requestId: saved.id, ...(changing ? after : {}) },
      changing ? before : undefined,
    );
    return saved;
  }
  let patch = input;
  if (request) {
    if (request.status !== 'PENDING')
      reject('RETASK_ALREADY_REVIEWED', 'Request already resolved.', 409);
    if (kind === 'withdraw' && (!c.client || request.requestedBy !== user))
      reject('RETASK_WITHDRAWAL_RESTRICTED', 'Only the requester may withdraw.', 403);
    if (kind === 'approve') {
      if (request.actionVersion !== a.version)
        reject(
          'RETASK_REVIEW_CONFLICT',
          'Action changed. Reject or withdraw and submit a refreshed request.',
          409,
        );
      patch = { ...v.edit.parse(request.proposedChanges), ...input };
      if (a.status === Status.COMPLETED && !input.reopen)
        reject('INVALID_STATUS_TRANSITION', 'Explicitly reopen completed work.', 409);
    }
    const status = kind === 'approve' ? 'APPROVED' : kind === 'reject' ? 'REJECTED' : 'WITHDRAWN';
    await m.update(Retask, id, {
      status,
      ...(kind === 'withdraw'
        ? { withdrawnAt: now }
        : { reviewedBy: user, reviewedAt: now, reviewRemarks: input.reviewRemarks ?? null }),
    });
    await event(
      'RETASK_' + status,
      { requestId: id, ...(requested !== undefined ? after : {}) },
      requested !== undefined ? before : undefined,
    );
    if (kind !== 'approve') return m.findOneByOrFail(Retask, { id });
  }
  const { assignedTo, notes, visibility, reason, status, reopen, reviewRemarks, ...fields } = patch;
  const est = normalizeEstimation(fields);
  const change: Partial<Item> = {
    ...fields,
    ...(est.estimatedHours !== undefined ? { estimatedHours: est.estimatedHours } : {}),
    ...(est.estimatedMinutes !== undefined ? { estimatedMinutes: est.estimatedMinutes } : {}),
    updatedBy: user,
  };
  if (kind === 'estimation' && !a.ownerId)
    reject('ACTION_NOT_ASSIGNED', 'Assign an employee before revising the estimate.', 409);
  if (assignedTo) {
    await requireOwner(m, c, assignedTo);
    Object.assign(change, {
      ownerId: assignedTo,
      assignedBy: user,
      assignedAt: now,
      ...(!previous ? { firstAssignedAt: now } : {}),
    });
    await event(
      previous ? 'ACTION_REASSIGNED' : 'ACTION_ASSIGNED',
      { assignedTo },
      { assignedTo: a.ownerId },
    );
  }
  const result = { ...a, ...change };
  const opening = kind === 'reopen' || reopen;
  const next = opening ? (status ?? Status.IN_PROGRESS) : status;
  if (kind !== 'update' && next !== Status.CANCELLED) validateFields(result, !!result.ownerId);
  if (next) {
    if (opening) {
      if (
        !c.manager ||
        a.status !== Status.COMPLETED ||
        [Status.COMPLETED, Status.CANCELLED].includes(next)
      )
        reject('INVALID_STATUS_TRANSITION', 'Only completed actions may reopen.', 409);
      await event('ACTION_REOPENED', { reason: reason ?? reviewRemarks ?? request?.requestReason });
    } else if (
      a.status === Status.COMPLETED ||
      a.status === Status.CANCELLED ||
      (!c.manager && [Status.NOT_STARTED, Status.CANCELLED].includes(next))
    )
      reject('INVALID_STATUS_TRANSITION', 'Transition restricted.', 409);
    if (next !== Status.CANCELLED && !result.ownerId)
      reject('ACTION_NOT_ASSIGNED', 'Assign an employee first.', 409);
    if (next !== Status.CANCELLED && c.manager && !assignedTo && result.ownerId)
      await requireOwner(m, c, result.ownerId);
    change.status = next;
    change.completedAt = next === Status.COMPLETED ? now : null;
    if (next === Status.CANCELLED) await close('Action cancelled.');
    if (next === Status.COMPLETED) await event('ACTION_COMPLETED');
    await event('STATUS_UPDATED', { status: next }, { status: a.status });
  }
  if (notes) {
    await m.insert(Update, {
      actionId,
      notes,
      visibility: visibility ?? 'INTERNAL',
      createdBy: user,
    });
    await event('UPDATE_ADDED', undefined, undefined, visibility ?? 'INTERNAL');
  }
  if (kind !== 'update') {
    if (!['status', 'reopen'].includes(kind)) change.version = a.version + 1;
    if (a.estimatedHours !== result.estimatedHours || a.estimatedMinutes !== result.estimatedMinutes) {
      await event(
        'ESTIMATION_UPDATED',
        { estimatedHours: result.estimatedHours, estimatedMinutes: result.estimatedMinutes, reason },
        { estimatedHours: a.estimatedHours, estimatedMinutes: a.estimatedMinutes },
      );
    }
    for (const [key, name] of [
      ['dueDate', 'DUE_DATE_UPDATED'],
      ['priority', 'PRIORITY_UPDATED'],
    ] as const)
      if (a[key] !== result[key])
        await event(name, { [key]: result[key], reason }, { [key]: a[key] });
    if (changing)
      await event(
        !target
          ? 'ACTION_CATEGORY_REMOVED'
          : a.taskCategoryId
            ? 'ACTION_CATEGORY_CHANGED'
            : 'ACTION_CATEGORY_ASSIGNED',
        { ...after, ...(request ? { requestId: id } : {}) },
        before,
      );
    if (kind === 'edit' || kind === 'approve')
      await event('ACTION_UPDATED', snapshot(result), snapshot(a));
    if (fields.estimatedHours === 0 || fields.estimatedMinutes === 0) {
      change.estimatedHours = null;
      change.estimatedMinutes = null;
    }
    change.identityHash = identity({ ...result, assignedTo: result.ownerId ?? undefined });
    await m.update(Item, actionId, change);
  }
  if (request) return m.findOneByOrFail(Retask, { id });
  if (!bulk) return repo.details(m, c, actionId);
}
