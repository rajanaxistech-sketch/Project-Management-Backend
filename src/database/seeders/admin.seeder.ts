import { EntityManager } from 'typeorm';
import { Role } from '../../entities/role.entity';
import { User } from '../../entities/user.entity';
import { SYSTEM } from '../../constants/permissions';
import { adminConfig } from '../../config/env';
import { hashPassword } from '../../utils/password';
export async function seedAdmin(m: EntityManager) {
  const role = await m.findOneByOrFail(Role, { systemKey: SYSTEM, isActive: true });
  if (await m.existsBy(User, { role: { id: role.id }, isActive: true })) return 0;
  const { ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD } = adminConfig();
  if (await m.findOne(User, { where: { email }, withDeleted: true }))
    throw Error('Administrator email already in use');
  await m.insert(User, {
    email,
    name,
    firstName: name,
    role,
    password: await hashPassword(ADMIN_PASSWORD),
  });
  return 1;
}
