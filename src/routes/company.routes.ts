import { Router } from 'express';
import { z } from 'zod';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { idParams, listFields, uuid } from '../validators/common.validator';
import { status } from '../validators/project.validator';
import { source } from '../database/data-source';
import { Company } from '../entities/company.entity';
import { Project } from '../entities/project.entity';
import { User } from '../entities/user.entity';
import { ok } from '../utils/api-response';
import { term, paginate } from '../utils/pagination';
import { ApiError } from '../utils/api-error';
import {
  companyPolicy,
  companyBody,
  findCompany,
  getCompanyUsage,
  saveCompany,
} from '../services/company.service';
const router = Router(),
  companies = Router(),
  m = source.manager;
companies.use(auth, permit(companyPolicy), (_req, res, next) => {
  res.locals.duplicateCode = 'COMPANY_ALREADY_EXISTS';
  next();
});
const page = z.strictObject({
  page: listFields.page,
  limit: listFields.limit.default(50),
  search: listFields.search,
  isActive: listFields.isActive,
});
companies.get(['/', '/dropdown'], async (req, res) => {
  const q = page.parse(req.query),
    b = m.createQueryBuilder(Company, 'c');
  if (req.path === '/dropdown') b.select(['c.id', 'c.name']).where({ isActive: true });
  else if (q.isActive !== undefined) b.where({ isActive: q.isActive });
  if (q.search) b.andWhere("LOWER(c.name) LIKE :term ESCAPE '!'", { term: term(q.search) });
  const [rows, total] = await b
    .orderBy('c.name')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
  ok(res, 'Companies', rows, 200, paginate(q.page, q.limit, total));
});
companies.post('/', async (req, res) =>
  ok(res, 'Created', await saveCompany(req.account!, undefined, companyBody.parse(req.body)), 201),
);
companies.patch('/:id', async (req, res) =>
  ok(
    res,
    'Updated',
    await saveCompany(
      req.account!,
      idParams.parse(req.params).id,
      companyBody
        .partial()
        .refine((x) => Object.keys(x).length > 0)
        .parse(req.body),
    ),
  ),
);
companies.patch('/:id/status', async (req, res) =>
  ok(
    res,
    'Updated',
    await saveCompany(req.account!, idParams.parse(req.params).id, status.parse(req.body)),
  ),
);
companies.delete('/:id', async (req, res) =>
  ok(res, 'Deleted', await saveCompany(req.account!, idParams.parse(req.params).id, null)),
);
companies.get('/:id', async (req, res) =>
  ok(res, 'Company', await findCompany(m, idParams.parse(req.params).id)),
);
companies.get('/:id/usage', async (req, res) =>
  ok(
    res,
    'Usage',
    await getCompanyUsage(m, (await findCompany(m, idParams.parse(req.params).id)).id),
  ),
);
for (const key of ['projects', 'clients'])
  companies.get('/:id/' + key, async (req, res) => {
    const companyId = (await findCompany(m, idParams.parse(req.params).id)).id,
      q = page.parse(req.query);
    const b = m
      .createQueryBuilder(key === 'projects' ? Project : User, 'x')
      .select(['x.id', 'x.name', 'x.companyId', 'x.isActive'])
      .where({ companyId });
    if (q.isActive !== undefined) b.andWhere({ isActive: q.isActive });
    if (q.search) b.andWhere("LOWER(x.name) LIKE :term ESCAPE '!'", { term: term(q.search) });
    const [rows, total] = await b
      .orderBy('x.name')
      .addOrderBy('x.id')
      .skip((q.page - 1) * q.limit)
      .take(q.limit)
      .getManyAndCount();
    ok(res, key, rows, 200, paginate(q.page, q.limit, total));
  });
router.use('/companies', companies);
router.get(
  ['/workspaces', '/workspaces/context', '/workspaces/:companyId/projects'],
  auth,
  async (req, res) => {
    const a = req.access!,
      q = z
        .strictObject({
          companyId: uuid.optional(),
          projectId: uuid.optional(),
          search: listFields.search,
        })
        .parse(req.query);
    const companyId = 'companyId' in req.params ? uuid.parse(req.params.companyId) : q.companyId;
    const selected = a.projects.find((p) => p.id === q.projectId);
    const id = companyId ?? selected?.companyId;
    if (
      (q.companyId && q.companyId !== id) ||
      (companyId && selected && selected.companyId !== companyId)
    )
      throw new ApiError(403, 'Project company mismatch', 'PROJECT_COMPANY_MISMATCH');
    if ((q.projectId && !selected) || (id && !a.projects.some((p) => p.companyId === id)))
      throw new ApiError(403, 'Workspace unavailable', 'WORKSPACE_ACCESS_DENIED');
    if (req.path === '/workspaces/context') {
      ok(res, 'Context', {
        company: a.projects.find((p) => p.companyId === id)?.company ?? null,
        project: selected ?? null,
        permissions: a.permissions,
        moduleKeys: a.permissions.filter((k) => k.endsWith('.view')).map((k) => k.slice(0, -5)),
        dashboard: a.permissions.filter((k) => k.startsWith('project.dashboard.')),
      });
      return;
    }
    const groups = new Map<
      string,
      { name: string; id: string; projects: { id: string; name: string }[] }
    >();
    const rows = a.projects.filter(
      (p) =>
        (!id || p.companyId === id) &&
        (!q.projectId || p.id === q.projectId) &&
        p.name.toLowerCase().includes(q.search?.toLowerCase() ?? ''),
    );
    for (const p of rows) {
      if (!groups.has(p.companyId)) groups.set(p.companyId, { ...p.company, projects: [] });
      groups.get(p.companyId)!.projects.push({ id: p.id, name: p.name });
    }
    ok(
      res,
      'Workspaces',
      req.path.endsWith('/projects')
        ? rows
        : {
            companies: [...groups.values()],
            totalCompanies: groups.size,
            totalProjects: rows.length,
          },
    );
  },
);
export default router;
