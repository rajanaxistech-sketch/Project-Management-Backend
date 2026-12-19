import { EntityManager } from 'typeorm';
import { z } from 'zod';
import { Company } from '../entities/company.entity';
import { Project } from '../entities/project.entity';
import { User } from '../entities/user.entity';
import { ApiError } from '../utils/api-error';
import { normalize } from '../validators/project.validator';
import { adminWrite } from './access.service';

export const companyPolicy = { superOnly: true, all: ['settings.companies.view'] };
export const companyBody = z.strictObject({
  name: z
    .string()
    .transform(normalize)
    .pipe(
      z
        .string()
        .min(2)
        .max(200)
        .regex(/^[^\p{Cc}]+$/u),
    ),
  email: z.email().max(255).nullish(),
  phone: z
    .string()
    .max(30)
    .regex(/^\+?[0-9][0-9 ()-]{5,28}[0-9]$/)
    .refine((s) => s.replace(/\D/g, '').length >= 7)
    .nullish(),
  website: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .nullish(),
  address: z.string().trim().max(10000).nullish(),
});
export async function findCompany(m: EntityManager, id: string, lock = false) {
  const company = await m.findOne(Company, {
    where: { id },
    ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
  });
  if (!company) throw new ApiError(404, 'Company not found', 'COMPANY_NOT_FOUND');
  return company;
}
export async function activeCompany(m: EntityManager, id: string) {
  const company = await findCompany(m, id, true);
  if (!company.isActive) throw new ApiError(409, 'Company inactive', 'COMPANY_INACTIVE');
  return company;
}
export async function getCompanyUsage(m: EntityManager, companyId: string) {
  const projectCount = await m.count(Project, { where: { companyId }, withDeleted: true });
  const clientCount = await m.count(User, { where: { companyId }, withDeleted: true });
  const isInUse = !!(projectCount + clientCount);
  const active =
    (await m.existsBy(Project, { companyId, isActive: true })) ||
    (await m.existsBy(User, { companyId, isActive: true }));
  return {
    projectCount,
    clientCount,
    isInUse,
    canDelete: !isInUse,
    canDeactivate: !active,
    canEdit: true,
  };
}
export function saveCompany(
  actor: User,
  id: string | undefined,
  input: Partial<z.infer<typeof companyBody>> | { isActive: boolean } | null,
) {
  return adminWrite(actor, companyPolicy, async (m) => {
    const row = id ? await findCompany(m, id, true) : m.create(Company, { createdBy: actor.id });
    if (id && (!input || ('isActive' in input && !input.isActive))) {
      const usage = await getCompanyUsage(m, id);
      if (input ? !usage.canDeactivate : !usage.canDelete)
        throw new ApiError(409, 'Company in use', 'COMPANY_IN_USE', usage);
    }
    Object.assign(row, input ?? { deletedAt: new Date(), deletedBy: actor.id, isActive: false }, {
      updatedBy: actor.id,
    });
    return m.save(row);
  });
}
