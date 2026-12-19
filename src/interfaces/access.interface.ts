import type { Permission } from '../entities/permission.entity';
import type { User } from '../entities/user.entity';
export interface Access {
  account: User;
  isSuperAdmin: boolean;
  catalog: Permission[];
  permissions: string[];
  projects: {
    id: string;
    name: string;
    companyId: string;
    company: { id: string; name: string };
  }[];
}
export interface Policy {
  all?: string[];
  any?: string[];
  superOnly?: boolean;
}
