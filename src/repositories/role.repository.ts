import { source } from '../database/data-source';
import { Role } from '../entities/role.entity';
const repo = source.getRepository(Role);
export const roles = {
  all: () => repo.find({ order: { name: 'ASC' } }),
  find: (id: string) => repo.findOneBy({ id }),
};
