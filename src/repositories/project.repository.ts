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
