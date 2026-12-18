import { EntityManager } from 'typeorm';
import { Project } from '../entities/project.entity';
import { source } from '../database/data-source';
import { Access, Policy } from '../interfaces/access.interface';
import { adminWrite } from './access.service';
import { lockActiveProjects } from './project.service';
import { ApiError } from '../utils/api-error';

export async function project(a: Access, id: string) {
  const p = a.projects.find((p) => p.id === id);
  if (p) return p;
  if (a.isSuperAdmin) {
    if (!(await source.manager.findOneBy(Project, { id })))
      throw new ApiError(404, 'Project not found.', 'PROJECT_NOT_FOUND');
    throw new ApiError(409, 'Project inactive.', 'PROJECT_INACTIVE');
  }
  throw new ApiError(403, 'Project access denied.', 'PROJECT_ACCESS_DENIED');
}
export function write<T>(
  a: Access,
  policy: Policy,
  id: string,
  run: (m: EntityManager, current: Access) => Promise<T>,
) {
  return adminWrite(a.account, policy, async (m, current) => {
    await lockActiveProjects(m, [id]);
    await project(current, id);
    return run(m, current);
  });
}
