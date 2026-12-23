import { activeCompany } from './company.service';
import { EntityManager, In } from 'typeorm';
import { Access } from '../interfaces/access.interface';
import { UserProject } from '../entities/user-project.entity';
import { randomUUID } from 'node:crypto';
import { source } from '../database/data-source';
import { User } from '../entities/user.entity';
import { Project } from '../entities/project.entity';
import { page, queryProjects } from '../repositories/project.repository';
import { ProjectQuery } from '../validators/project.validator';
import { paginate } from '../utils/pagination';
import { actions, dependencies, requireUnused, usage } from './project-usage.service';
import { adminWrite, deny } from './access.service';
import { ApiError } from '../utils/api-error';
import { seedDefaultTaskCategoriesForProject } from '../database/seeders/task-category.seeder';
export async function replaceProjects(m: EntityManager, a: Access, userId: string, ids: string[]) {
  if (!a.isSuperAdmin) deny();
  if (ids.some((id) => !a.projects.some((p) => p.id === id)))
    throw new ApiError(400, 'Invalid project assignment');
  const current = await m.findBy(UserProject, { userId });
  const removed = current.filter((p) => !ids.includes(p.projectId));
  if (removed.length)
    await m.delete(UserProject, { userId, projectId: In(removed.map((p) => p.projectId)) });
  const added = ids.filter((id) => !current.some((p) => p.projectId === id));
  if (added.length) {
    await lockActiveProjects(m, added);
    for (let i = 0; i < added.length; i += 500)
      await m.insert(
        UserProject,
        added
          .slice(i, i + 500)
          .map((projectId) => ({ userId, projectId, createdBy: a.account.id })),
      );
  }
  return a.projects.filter((p) => ids.includes(p.id));
}

export const master = { all: ['settings.projects.view'] };
function missing(): never {
  throw new ApiError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
}
async function locked(m: EntityManager, ids: string[]) {
  if (!m.queryRunner?.isTransactionActive) throw Error('Project lock requires a transaction');
  const rows = await m
    .createQueryBuilder(Project, 'p')
    .where({ id: In(ids) })
    .orderBy('p.id', 'ASC')
    .setLock('pessimistic_write')
    .getMany();
  if (rows.length !== new Set(ids).size) missing();
  return rows;
}
export async function lockActiveProjects(m: EntityManager, ids: string[]) {
  const rows = await locked(m, ids);
  if (rows.some((p) => !p.isActive))
    throw new ApiError(409, 'Project is inactive.', 'PROJECT_INACTIVE');
  return rows;
}

function info(p: Project) {
  const { id, name, isActive, createdAt, updatedAt, createdBy, updatedBy } = p;
  return {
    id,
    name,
    companyId: p.companyId,
    company: p.company && { id: p.company.id, name: p.company.name },
    isActive,
    createdAt,
    updatedAt,
    createdBy,
    updatedBy,
    createdByName: p.creator?.name,
    updatedByName: p.updater?.name,
  };
}
export async function list(q: ProjectQuery, a: Access) {
  const [rows, totalRecords] = await page(
    source.manager,
    q,
    a.isSuperAdmin ? undefined : a.projects.map((p) => p.id),
  );
  const counts = await dependencies(source.manager, a.isSuperAdmin ? rows.map((p) => p.id) : []);
  return {
    data: rows.map((p) => ({
      ...info(p),
      ...(a.isSuperAdmin
        ? actions(Object.values(counts.get(p.id)!).some(Boolean), p.isActive)
        : { canEdit: true, canDelete: false, canChangeStatus: false }),
    })),
    pagination: { ...paginate(q.page, q.limit, totalRecords), totalRecords },
  };
}
export async function details(id: string, a: Access) {
  if (!a.isSuperAdmin && !a.projects.some((p) => p.id === id)) deny();
  const p = await queryProjects(source.manager).andWhere('p.id=:id', { id }).getOne();
  if (!p) missing();
  const counts = await dependencies(source.manager, a.isSuperAdmin ? [id] : []);
  return {
    ...info(p),
    ...(a.isSuperAdmin
      ? actions(Object.values(counts.get(id)!).some(Boolean), p.isActive)
      : { canEdit: true, canDelete: false, canChangeStatus: false }),
  };
}
export async function projectUsage(id: string) {
  const p = await queryProjects(source.manager).andWhere({ id }).getOne();
  if (!p) missing();
  const data = await usage(source.manager, id, p.isActive);
  return {
    projectId: id,
    projectName: p.name,
    companyId: p.companyId,
    company: p.company,
    ...data,
    message: data.isInUse
      ? 'This project is associated with existing records.'
      : 'No associated records.',
  };
}
export function create(actor: User, name: string, companyId: string) {
  return adminWrite(actor, { ...master, superOnly: true }, async (m) => {
    const company = await activeCompany(m, companyId);
    const p = m.create(Project, {
      companyId,
      company,
      key: randomUUID(),
      name,
      createdBy: actor.id,
      isActive: true,
    });
    const saved = await m.save(p);
    await seedDefaultTaskCategoriesForProject(m, saved.id, actor.id);
    return info(saved);
  });
}
export function change(
  actor: User,
  id: string,
  input: { name: string } | { isActive: boolean } | null,
) {
  return adminWrite(actor, master, async (m, a) => {
    if (!a.isSuperAdmin && (!input || !('name' in input) || !a.projects.some((p) => p.id === id)))
      deny();
    const [p] = await locked(m, [id]);
    if (!input) {
      await requireUnused(m, id, p.isActive, 'deleted');
      await m.update(Project, id, {
        deletedAt: new Date(),
        deletedBy: actor.id,
        updatedBy: actor.id,
      });
      return { id };
    }
    if ('isActive' in input && input.isActive) await activeCompany(m, p.companyId);
    if ('name' in input) p.name = input.name;
    else {
      if (input.isActive === p.isActive) return info(p);
      if (!input.isActive) await requireUnused(m, id, true, 'deactivated');
      p.isActive = input.isActive;
    }
    p.updatedBy = actor.id;
    const saved = await m.save(p);
    await seedDefaultTaskCategoriesForProject(m, saved.id, actor.id);
    return info(saved);
  });
}
