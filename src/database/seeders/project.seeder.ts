import { EntityManager } from 'typeorm';
import { Project } from '../../entities/project.entity';
export async function seedProjects(m: EntityManager, createdBy: string) {
  let count = 0;
  for (const [key, name] of Object.entries({
    healtheria: 'Healtheria',
    cleopia_fragrances: 'Cleopia Fragrances',
  })) {
    if (await m.findOne(Project, { where: { key }, withDeleted: true })) continue;
    await m.insert(Project, { key, name, createdBy });
    count++;
  }
  return count;
}
