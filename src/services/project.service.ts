import { EntityManager, In } from 'typeorm';
import { Access } from '../interfaces/access.interface';
import { UserProject } from '../entities/user-project.entity';
import { deny } from './access.service';
import { ApiError } from '../utils/api-error';
export async function replaceProjects(m: EntityManager, a: Access, userId: string, ids: string[]) {
  if (!a.isSuperAdmin) deny();
  if (ids.some((id) => !a.projects.some((p) => p.id === id)))
    throw new ApiError(400, 'Invalid project assignment');
  const current = await m.findBy(UserProject, { userId });
  const removed = current.filter((p) => !ids.includes(p.projectId));
  if (removed.length)
    await m.delete(UserProject, { userId, projectId: In(removed.map((p) => p.projectId)) });
  const added = ids.filter((id) => !current.some((p) => p.projectId === id));
  for (const projectId of added)
    await m.insert(UserProject, { userId, projectId, createdBy: a.account.id });
  return a.projects.filter((p) => ids.includes(p.id));
}
