import { ProjectQuery } from '../validators/project.validator';
import { term } from '../utils/pagination';
import { EntityManager } from 'typeorm';
import { Project } from '../entities/project.entity';
import { UserProject } from '../entities/user-project.entity';
export function projects(
  m: EntityManager,
  userId?: string,
  client?: { companyId: string | null; restrictProjects: boolean },
) {
  const q = m
    .createQueryBuilder(Project, 'p')
    .innerJoin('p.company', 'company', 'company.isActive=:enabled', { enabled: true })
    .select(['p.id', 'p.name', 'p.companyId', 'company.id', 'company.name'])
    .where({ isActive: true })
    .orderBy('p.name', 'ASC');
  if (client) q.andWhere('p.companyId=:company', { company: client.companyId });
  if (userId && (!client || client.restrictProjects))
    q.innerJoin(UserProject, 'up', 'up.project_id=p.id AND up.user_id=:userId', { userId });
  return q.getMany();
}

export function queryProjects(m: EntityManager) {
  return m
    .createQueryBuilder(Project, 'p')
    .withDeleted()
    .innerJoin('p.company', 'company')
    .addSelect(['company.id', 'company.name'])
    .leftJoin('p.creator', 'creator')
    .leftJoin('p.updater', 'updater')
    .addSelect(['creator.name', 'updater.name'])
    .where('p.deletedAt IS NULL');
}
export function page(m: EntityManager, q: ProjectQuery, ids?: string[]) {
  const builder = queryProjects(m);
  if (ids) builder.andWhere(ids.length ? 'p.id IN (:...ids)' : '1=0', { ids });
  if (q.companyId) builder.andWhere({ companyId: q.companyId });
  if (q.search)
    builder.andWhere("LOWER(p.name) LIKE :search ESCAPE '!'", { search: term(q.search) });
  if (q.isActive !== undefined) builder.andWhere('p.isActive=:active', { active: q.isActive });
  return builder
    .orderBy('p.' + q.sortBy, q.sortOrder)
    .addOrderBy('p.id', 'ASC')
    .offset((q.page - 1) * q.limit)
    .limit(q.limit)
    .getManyAndCount();
}
