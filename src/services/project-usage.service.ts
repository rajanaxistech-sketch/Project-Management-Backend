import { TaskCategory } from '../entities/task-category.entity';
import { Approval, ActionWorkLog } from '../entities/work.entity';
import { DocumentFile, DocumentFolder } from '../entities/document.entity';
import { ActionTrackerItem } from '../entities/action-tracker.entity';
import { EntityManager } from 'typeorm';
import { ProjectPassword, PasswordCategory } from '../entities/password.entity';
import { UserProject } from '../entities/user-project.entity';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';

import { ContentCalendar } from '../entities/content-calendar.entity';
type Counts = { projectId: string; count: string | number }[];
type Dependency = (m: EntityManager, ids: string[], detailed: boolean) => Promise<Counts>;

// Register each business relationship here. Include historical rows.

const grouped =
  (
    entity:
      | typeof TaskCategory
      | typeof PasswordCategory
      | typeof DocumentFolder
      | typeof DocumentFile
      | typeof Approval
      | typeof ActionWorkLog,
  ): Dependency =>
  (m, ids, detailed) =>
    m
      .createQueryBuilder(entity, 'd')
      .withDeleted()
      .select('d.projectId', 'projectId')
      .addSelect(detailed ? 'COUNT(*)' : '1', 'count')
      .where('d.projectId IN (:...ids)', { ids })
      .groupBy('d.projectId')
      .getRawMany();
const sources: Record<string, Dependency> = {
  taskCategories: grouped(TaskCategory),
  approvals: grouped(Approval),
  workLogs: grouped(ActionWorkLog),
  passwordCategories: grouped(PasswordCategory),
  documentFiles: grouped(DocumentFile),
  documentFolders: grouped(DocumentFolder),
  actionTracker: (m, ids, detailed) =>
    m
      .createQueryBuilder(ActionTrackerItem, 'c')
      .withDeleted()
      .select('c.projectId', 'projectId')
      .addSelect(detailed ? 'COUNT(*)' : '1', 'count')
      .where('c.projectId IN (:...ids)', { ids })
      .groupBy('c.projectId')
      .getRawMany(),
  contentCalendar: (m, ids, detailed) =>
    m
      .createQueryBuilder(ContentCalendar, 'c')
      .withDeleted()
      .select('c.projectId', 'projectId')
      .addSelect(detailed ? 'COUNT(*)' : '1', 'count')
      .where('c.projectId IN (:...ids)', { ids })
      .groupBy('c.projectId')
      .getRawMany(),
  passwords: (m, ids, detailed) =>
    m
      .createQueryBuilder(ProjectPassword, 'p')
      .withDeleted()
      .select('p.projectId', 'projectId')
      .addSelect(detailed ? 'COUNT(*)' : '1', 'count')
      .where('p.projectId IN (:...ids)', { ids })
      .groupBy('p.projectId')
      .getRawMany(),
  assignedUsers: (m, ids, detailed) =>
    m
      .createQueryBuilder(UserProject, 'link')
      .select('link.projectId', 'projectId')
      .addSelect(detailed ? 'COUNT(*)' : '1', 'count')
      .where('link.projectId IN (:...ids)', { ids })
      .groupBy('link.projectId')
      .getRawMany(),
};

export function actions(isInUse: boolean, isActive: boolean) {
  return {
    isInUse,
    canEdit: true,
    canDelete: !isInUse,
    canChangeStatus: !isActive || !isInUse,
    canDeactivate: isActive && !isInUse,
  };
}

export async function dependencies(
  m: EntityManager,
  ids: string[],
  detailed = false,
  registry = sources,
) {
  const results = new Map<string, Record<string, number>>(ids.map((id) => [id, {}]));
  if (!ids.length) return results;
  try {
    for (const [key, read] of Object.entries(registry)) {
      for (const row of results.values()) row[key] = 0;
      for (const row of await read(m, ids, detailed)) {
        const count = Number(row.count);
        if (!Number.isSafeInteger(count) || count < 0) throw Error('Invalid dependency count');
        results.get(row.projectId.toLowerCase())![key] = count;
      }
    }
    return results;
  } catch (err) {
    logger.error('PROJECT_USAGE', 'Unable to verify project usage', { projectIds: ids, err });
    throw new ApiError(500, 'Unable to verify project usage.', 'PROJECT_USAGE_CHECK_FAILED');
  }
}
export async function usage(m: EntityManager, id: string, isActive: boolean) {
  const counts = (await dependencies(m, [id], true)).get(id)!;
  const totalDependencies = Object.values(counts).reduce((a, b) => a + b, 0);
  return { ...actions(totalDependencies > 0, isActive), dependencies: counts, totalDependencies };
}
export async function requireUnused(
  m: EntityManager,
  id: string,
  isActive: boolean,
  operation: 'deleted' | 'deactivated',
) {
  const data = await usage(m, id, isActive);
  assertUnused(data, operation);
}
export function assertUnused(
  data: Awaited<ReturnType<typeof usage>>,
  operation: 'deleted' | 'deactivated',
) {
  if (data.isInUse)
    throw new ApiError(
      409,
      'This project cannot be ' + operation + ' because it is currently in use.',
      'PROJECT_IN_USE',
      data,
    );
}
