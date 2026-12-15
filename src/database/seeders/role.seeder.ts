import { EntityManager } from 'typeorm';
import { Role } from '../../entities/role.entity';
import { RoleName } from '../../enums/role.enum';
export async function seedRoles(m: EntityManager) {
  const repo = m.getRepository(Role);
  let count = 0;
  for (const [name, description] of [
    [RoleName.ADMIN, 'User administration'],
    [RoleName.MANAGER, 'Project manager'],
    [RoleName.MEMBER, 'Team member'],
  ] as const) {
    if (!(await repo.existsBy({ name }))) {
      await repo.insert({ name, description });
      count++;
    }
  }
  return count;
}
