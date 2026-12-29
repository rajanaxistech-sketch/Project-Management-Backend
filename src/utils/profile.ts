import { User } from '../entities/user.entity';
import { Role } from '../entities/role.entity';
export function roleInfo({
  id,
  name,
  description,
  seedKey,
  isActive,
  isSystemRole,
  createdAt,
  updatedAt,
}: Role) {
  return { id, name, description, seedKey, isActive, isSystemRole, createdAt, updatedAt };
}
export function publicUser({
  id,
  name,
  companyId,
  restrictProjects,
  firstName,
  lastName,
  mobileNumber,
  email,
  role,
  isActive,
  createdAt,
  updatedAt,
  lastLoginAt,
}: User) {
  return {
    id,
    name,
    companyId,
    restrictProjects,
    firstName,
    lastName,
    mobileNumber,
    email,
    role: roleInfo(role),
    isActive,
    createdAt,
    updatedAt,
    lastLoginAt,
  };
}
