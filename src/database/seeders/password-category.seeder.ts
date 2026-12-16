import { EntityManager } from 'typeorm';
import { PasswordCategory } from '../../entities/password.entity';
export async function seedPasswordCategories(m: EntityManager, createdBy: string) {
  let count = 0;
  for (const name of ['Gmail', 'SOP', 'Cprocket']) {
    const seedKey = name.toLowerCase();
    if (await m.findOne(PasswordCategory, { where: { seedKey }, withDeleted: true })) continue;
    const existing = await m
      .createQueryBuilder(PasswordCategory, 'c')
      .withDeleted()
      .where('LOWER(c.name)=:seedKey', { seedKey })
      .getOne();
    if (existing) {
      await m.update(PasswordCategory, existing.id, { seedKey });
      continue;
    }
    await m.insert(PasswordCategory, { name, seedKey, createdBy });
    count++;
  }
  return count;
}
