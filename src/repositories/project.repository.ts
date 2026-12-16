import { ProjectQuery } from '../validators/project.validator';
import { term } from '../utils/pagination';
import { EntityManager } from 'typeorm';
import { Project } from '../entities/project.entity';
import { UserProject } from '../entities/user-project.entity';
export function projects(m: EntityManager, userId?: string) {
  const q = m
    .createQueryBuilder(Project, 'p')
    .select(['p.id', 'p.name'])
    .where({ isActive: true })
    .orderBy('p.name', 'ASC');
  if (userId)
    q.innerJoin(UserProject, 'up', 'up.project_id=p.id AND up.user_id=:userId', { userId });
  return q.getMany();
}

export function queryProjects(m: EntityManager) {
  return m
    .createQueryBuilder(Project, 'p')
    .withDeleted()
    .leftJoin('p.creator', 'creator')
    .leftJoin('p.updater', 'updater')
    .addSelect(['creator.name', 'updater.name'])
    .where('p.deletedAt IS NULL');
}
export function page(m: EntityManager, q: ProjectQuery) {
  const builder = queryProjects(m);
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
