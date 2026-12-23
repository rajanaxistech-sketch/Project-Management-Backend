import { EntityManager } from 'typeorm';
import { Project } from '../../entities/project.entity';
import { TaskCategory, TaskCategoryEvent } from '../../entities/task-category.entity';
import { categoryKey } from '../../validators/task-category.validator';

export const DEFAULT_TASK_CATEGORIES = [
  'Website Content Writing',
  'Graphic Designing',
  'Website Development',
  'Social Media Marketing',
  'Video Editing',
  'SEO',
  'Meta Advertising',
  'Website Maintenance',
] as const;

export interface ProjectCategorySeedResult {
  projectId: string;
  initialized: boolean;
  created: number;
  matched: number;
  skipped: boolean;
}

export interface TaskCategorySeederStats {
  projectsInspected: number;
  projectsInitialized: number;
  categoriesCreated: number;
  existingMatched: number;
  projectsSkipped: number;
}

/**
 * Atomically initializes the eight approved default Task Categories for a single project
 * if it has not been initialized yet. Preserves existing matching categories and never
 * recreates or overwrites categories after initial project seeding.
 */
export async function seedDefaultTaskCategoriesForProject(
  m: EntityManager,
  projectId: string,
  actorId: string,
): Promise<ProjectCategorySeedResult> {
  if (!m.queryRunner?.isTransactionActive) {
    throw new Error('Default task category initialization requires an active transaction');
  }

  const project = await m
    .createQueryBuilder(Project, 'p')
    .where('p.id = :projectId', { projectId })
    .setLock('pessimistic_write')
    .getOne();

  if (!project || project.deletedAt || !project.isActive) {
    return { projectId, initialized: false, created: 0, matched: 0, skipped: true };
  }

  if (project.taskCategoriesSeededAt) {
    return { projectId, initialized: false, created: 0, matched: 0, skipped: true };
  }

  const existing = await m.findBy(TaskCategory, { projectId });
  const existingKeys = new Set(existing.map((c) => c.normalizedName));

  let created = 0;
  let matched = 0;

  for (const name of DEFAULT_TASK_CATEGORIES) {
    const normalizedName = categoryKey(name);
    if (existingKeys.has(normalizedName)) {
      matched++;
      continue;
    }

    const category = m.create(TaskCategory, {
      projectId,
      name,
      normalizedName,
      isActive: true,
      createdBy: actorId,
    });
    const saved = await m.save(category);
    await m.insert(TaskCategoryEvent, {
      projectId,
      companyId: project.companyId,
      categoryId: saved.id,
      createdBy: actorId,
      eventType: 'TASK_CATEGORY_CREATED',
      newName: name,
    });
    existingKeys.add(normalizedName);
    created++;
  }

  await m.update(Project, projectId, { taskCategoriesSeededAt: new Date() });

  return {
    projectId,
    initialized: true,
    created,
    matched,
    skipped: false,
  };
}

/**
 * Seeds default Task Categories for all eligible (active, non-deleted, active-company) projects.
 */
export async function seedTaskCategories(
  m: EntityManager,
  actorId: string,
): Promise<TaskCategorySeederStats> {
  const projects = await m
    .createQueryBuilder(Project, 'p')
    .innerJoin('p.company', 'c', 'c.isActive = :companyActive AND c.deletedAt IS NULL', {
      companyActive: true,
    })
    .where('p.isActive = :projectActive', { projectActive: true })
    .orderBy('p.createdAt', 'ASC')
    .getMany();

  const stats: TaskCategorySeederStats = {
    projectsInspected: projects.length,
    projectsInitialized: 0,
    categoriesCreated: 0,
    existingMatched: 0,
    projectsSkipped: 0,
  };

  for (const project of projects) {
    const result = await seedDefaultTaskCategoriesForProject(m, project.id, actorId);
    if (result.skipped) {
      stats.projectsSkipped++;
    } else if (result.initialized) {
      stats.projectsInitialized++;
      stats.categoriesCreated += result.created;
      stats.existingMatched += result.matched;
    }
  }

  return stats;
}
