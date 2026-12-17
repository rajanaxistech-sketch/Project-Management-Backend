import { createHash, randomUUID } from 'node:crypto';
import { EntityManager, In } from 'typeorm';
import { z } from 'zod';
import { User } from '../entities/user.entity';
import {
  ActionTrackerItem as Item,
  ActionTrackerSetting as Setting,
  ActionTrackerUpdate as Update,
} from '../entities/action-tracker.entity';
import { normalize, Source, Status } from '../constants/action-tracker';
import * as repo from '../repositories/action-tracker.repository';
import { ApiError } from '../utils/api-error';
import * as v from '../validators/action-tracker.validator';
type Context = repo.Context;
async function requireOwner(m: EntityManager, c: Context, id: string, tracker = false) {
  if ((await repo.owners(m, c.project.id)).some((u) => u.id === id)) return;
  if (tracker)
    throw new ApiError(
      400,
      'Choose an active tracker owner in this project.',
      'INVALID_TRACKER_OWNER',
    );
  const user = await m.findOneBy(User, { id });
  if (!user) throw new ApiError(400, 'Unknown owner.', 'OWNER_NOT_FOUND');
  if (!user.isActive) throw new ApiError(400, 'Owner inactive.', 'OWNER_INACTIVE');
  throw new ApiError(400, 'Owner unavailable in this project.', 'OWNER_NOT_ASSIGNED_TO_PROJECT');
}
export async function configure(m: EntityManager, c: Context, input: z.infer<typeof v.settings>) {
  await requireOwner(m, c, input.trackerOwnerId, true);
  const projectId = c.project.id;
  if (await m.existsBy(Setting, { projectId }))
    await m.update(Setting, { projectId }, { ...input, updatedBy: c.user });
  else await m.insert(Setting, { ...input, projectId, createdBy: c.user });
  return repo.settings(m, c.project);
}
export function identity(
  x: Pick<v.Input, 'action' | 'person' | 'ownerId' | 'dateRaised' | 'dueDate'>,
) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        normalize(x.action),
        normalize(x.person),
        x.ownerId,
        x.dateRaised,
        x.dueDate,
      ]),
    )
    .digest('hex');
}
// Called under project-access.write's transaction and project lock. Include deleted
// records and reserve every explicit reference before allocating any blank ones.
export async function insert(m: EntityManager, c: Context, inputs: v.Input[], source: Source) {
  if (!m.queryRunner?.isTransactionActive)
    throw Error('Reference allocation requires a project write transaction.');
  const projectId = c.project.id;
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
  let next = 0;
  const rows = inputs.map(({ notes, referenceNo, ...data }) => {
    const id = randomUUID();
    if (notes) updates.push({ actionId: id, notes, createdBy: c.user });
    return {
      ...data,
      id,
      referenceNo: referenceNo ?? available[next++],
      projectId,
      identityHash: identity(data),
      createdBy: c.user,
      source,
      completedAt: source === Source.MANUAL && data.status === Status.COMPLETED ? new Date() : null,
    };
  });
  for (let i = 0; i < rows.length; i += 75) await m.insert(Item, rows.slice(i, i + 75));
  for (let i = 0; i < updates.length; i += 250) await m.insert(Update, updates.slice(i, i + 250));
  return rows;
}
export async function create(m: EntityManager, c: Context, input: v.Input) {
  await requireOwner(m, c, input.ownerId);
  const [row] = await insert(m, c, [input], Source.MANUAL);
  return repo.details(m, c, row.id);
}
type Patch = Partial<Omit<v.Input, 'referenceNo'>>;
export async function mutate(
  m: EntityManager,
  c: Context,
  ids: string[],
  patch: Patch | null,
  bulk: boolean,
) {
  const projectId = c.project.id,
    updatedBy = c.user,
    now = new Date();
  const rows = await repo.records(m, projectId, ids);
  const where = { projectId, id: In(ids) };
  if (!patch) {
    await m.update(Item, where, { updatedBy, deletedAt: now, deletedBy: updatedBy });
    return { deletedCount: ids.length };
  }
  const { notes, ...values } = patch;
  if (values.ownerId) await requireOwner(m, c, values.ownerId);
  if (values.status && bulk) {
    const changed = rows.filter((r) => r.status !== values.status);
    if (changed.length)
      await m.update(
        Item,
        { projectId, id: In(changed.map((r) => r.id)) },
        {
          status: values.status,
          updatedBy,
          completedAt: values.status === Status.COMPLETED ? now : null,
        },
      );
    return { updatedCount: changed.length };
  }
  const change = { ...values, updatedBy, updatedAt: now };
  if (bulk) {
    // Owner is part of the Excel identity. Update all hashes in one statement.
    const params: Record<string, string> = {};
    const cases = rows.map((r, i) => {
      params['id' + i] = r.id;
      params['hash' + i] = identity({ ...r, ...values });
      return 'WHEN :id' + i + ' THEN :hash' + i;
    });
    await m
      .createQueryBuilder()
      .update(Item)
      .set({ ...change, identityHash: () => 'CASE id ' + cases.join(' ') + ' END' })
      .where(where)
      .setParameters(params)
      .execute();
    return { updatedCount: rows.length };
  }
  const result = { ...rows[0], ...values };
  if (result.dateRaised > c.day)
    throw new ApiError(400, 'Date raised cannot be in the future.', 'INVALID_DATE_RAISED');
  if (result.dueDate < result.dateRaised)
    throw new ApiError(400, 'Due date cannot precede date raised.', 'DUE_DATE_BEFORE_DATE_RAISED');
  const completion =
    values.status && values.status !== rows[0].status
      ? { completedAt: values.status === Status.COMPLETED ? now : null }
      : {};
  await m.update(Item, where, { ...change, ...completion, identityHash: identity(result) });
  if (notes) await m.insert(Update, { actionId: ids[0], notes, createdBy: updatedBy });
  return repo.details(m, c, ids[0]);
}
