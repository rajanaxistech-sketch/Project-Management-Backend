import { Company } from '../../entities/company.entity';
import { initialCompany } from '../../config/env';
import { EntityManager } from 'typeorm';
import { Project } from '../../entities/project.entity';
export async function seedProjects(m: EntityManager, createdBy: string) {
  let count = 0;
  const companyName = initialCompany();
  const existing = await m
    .createQueryBuilder(Project, 'p')
    .withDeleted()
    .innerJoinAndSelect('p.company', 'c')
    .where('p.key IN (:...keys)', { keys: ['healtheria', 'cleopia_fragrances'] })
    .getMany();
  if (existing.length === 2) return 0;
  const company =
    existing[0]?.company ??
    (await m
      .createQueryBuilder(Company, 'c')
      .where('LOWER(c.name)=:name', { name: companyName.toLowerCase() })
      .getOne()) ??
    (await m.save(Company, { name: companyName, createdBy }));
  if (!company.isActive) throw Error('Initial company inactive');

  for (const [key, name] of Object.entries({
    healtheria: 'Healtheria',
    cleopia_fragrances: 'Cleopia Fragrances',
  })) {
    if (await m.findOne(Project, { where: { key }, withDeleted: true })) continue;
    if (
      await m
        .createQueryBuilder(Project, 'p')
        .withDeleted()
        .where({ companyId: company.id })
        .andWhere('LOWER(p.name) IN (:...names)', {
          names: key === 'healtheria' ? ['healtheria'] : ['cleopia', 'cleopia fragrances'],
        })
        .getOne()
    )
      continue;
    await m.insert(Project, { key, name, createdBy, companyId: company.id });
    count++;
  }
  return count;
}
