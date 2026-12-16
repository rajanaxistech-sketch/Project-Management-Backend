import { EntityManager } from 'typeorm';
import { Role } from '../../entities/role.entity';
import { SYSTEM } from '../../constants/permissions';
export async function seedRoles(m: EntityManager) {
  let count = 0;
  const roles = await m.find(Role, { withDeleted: true });
  for (const name of [
    'Super Admin',
    'Project Manager',
    'Graphic Designer',
    'Developer',
    'Client',
    'MEMBER',
  ]) {
    const seedKey = name.toLowerCase().replaceAll(' ', '_');
    const system = seedKey === SYSTEM;
    if (roles.some((r) => (system ? r.systemKey === SYSTEM : r.seedKey === seedKey))) continue;
    const match = roles.find((r) => r.name.trim().toLowerCase() === name.toLowerCase());
    if (match) {
      if (name === 'MEMBER' && !match.seedKey) {
        await m.update(Role, match.id, { seedKey });
        continue;
      }
      throw Error('Conflicting role name: ' + name);
    }
    await m.insert(Role, {
      name,
      seedKey,
      isSystemRole: system,
      ...(system ? { systemKey: SYSTEM } : {}),
    });
    count++;
  }
  return count;
}
