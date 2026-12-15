import { users } from '../repositories/user.repository';
import { roles } from '../repositories/role.repository';
import { getSetting } from '../repositories/setting.repository';
import { NewUser, UserEdit, UserQuery } from '../validators/user.validator';
import { RoleName } from '../enums/role.enum';
import { ApiError } from '../utils/api-error';
import { hashPassword } from '../utils/password';
import { paginate } from '../utils/pagination';
import { PAGE_SIZE } from '../constants/app.constants';
import { sendEmail } from './email.service';
import { appConfig } from '../config/env';
export const listRoles = roles.all;
export async function find(id: string) {
  const user = await users.find(id);
  if (!user) throw new ApiError(404, 'User not found');
  return user;
}
async function getRole(id: string) {
  const role = await roles.find(id);
  if (!role) throw new ApiError(400, 'Unknown role');
  return role;
}
export async function create({ name, email, password, roleId }: NewUser) {
  const role = await getRole(roleId);
  const id = await users.create({ name, email, role, password: await hashPassword(password) });
  void sendEmail({
    to: email,
    subject: 'Welcome',
    template: 'welcome',
    context: { name, loginUrl: new URL('/login', appConfig().FRONTEND_URL).href },
  }).catch(() => console.error('Welcome email failed'));
  return find(id);
}
export async function edit(id: string, input: UserEdit) {
  const role = input.roleId ? await getRole(input.roleId) : undefined;
  await users.edit(id, async (user, count) => {
    if (!user) throw new ApiError(404, 'User not found');
    const active = input.isActive ?? user.isActive;
    const nextRole = role ?? user.role;
    if (
      user.isActive &&
      user.role.name === RoleName.ADMIN &&
      count === 1 &&
      (!active || nextRole.name !== RoleName.ADMIN)
    )
      throw new ApiError(409, 'Keep at least one active administrator');
    if (
      active !== user.isActive ||
      nextRole.id !== user.role.id ||
      (input.email && input.email !== user.email)
    )
      user.tokenVersion++;
    user.role = nextRole;
    user.isActive = active;
    user.name = input.name ?? user.name;
    user.email = input.email ?? user.email;
  });
  return find(id);
}
export async function list(q: UserQuery) {
  const configured = q.limit ?? Number(await getSetting('DEFAULT_PAGE_SIZE'));
  const limit =
    Number.isInteger(configured) && configured >= 1 && configured <= 100 ? configured : PAGE_SIZE;
  const [data, total] = await users.list(q, limit);
  return { data, pagination: paginate(q.page, limit, total) };
}
