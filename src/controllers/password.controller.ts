import { RequestHandler, Response } from 'express';
import * as category from '../services/password-category.service';
import * as password from '../services/project-password.service';
import { ok } from '../utils/api-response';
import { paginate } from '../utils/pagination';

function page(res: Response, { data, total }: { data: unknown[]; total: number }) {
  const { page, limit } = res.locals.query;
  const pagination = { ...paginate(page, limit, total), totalRecords: total };
  ok(res, 'Records retrieved.', data, 200, pagination);
}
export const categories: RequestHandler = async (req, res) =>
  page(res, await category.list(req.access!, res.locals.params.projectId, res.locals.query));
export const dropdown: RequestHandler = async (req, res) =>
  ok(
    res,
    'Categories',
    await category.dropdown(res.locals.params.projectId, res.locals.query.search),
  );
export const categoryInfo =
  (usage = false): RequestHandler =>
  async (req, res) =>
    ok(
      res,
      'Category',
      await category.details(req.access!, res.locals.params.projectId, res.locals.params.id, usage),
    );
export const changeCategory: RequestHandler = async (req, res) => {
  res.locals.duplicateCode = 'PASSWORD_CATEGORY_ALREADY_EXISTS';
  const data = await category.write(
    req.access!,
    res.locals.policy,
    res.locals.params.projectId,
    res.locals.params.id,
    req.method === 'DELETE' ? null : res.locals.body,
  );
  ok(res, 'Category saved.', data, req.method === 'POST' ? 201 : 200);
};
export const list: RequestHandler = async (req, res) =>
  page(res, await password.list(req.access!, res.locals.params.projectId, res.locals.query));
export const details: RequestHandler = async (req, res) =>
  ok(
    res,
    'Credential',
    await password.details(req.access!, res.locals.params.projectId, res.locals.params.id),
  );
export const access: RequestHandler = async (req, res) => {
  const { projectId, id } = res.locals.params;
  const { accessGivenTo } = await password.details(req.access!, projectId, id);
  ok(res, 'Access recipients', { id, accessGivenTo });
};
export const users: RequestHandler = async (req, res) =>
  ok(res, 'Project users', await password.users(res.locals.params.projectId));
export const history: RequestHandler = async (req, res) =>
  page(
    res,
    await password.history(
      req.access!,
      res.locals.params.projectId,
      res.locals.params.id,
      res.locals.query,
    ),
  );
export const change =
  (kind: Parameters<typeof password.write>[4]['kind']): RequestHandler =>
  async (req, res) => {
    res.locals.duplicateCode = 'PASSWORD_ALREADY_EXISTS';
    const { projectId, id } = res.locals.params;
    const data = await password.write(req.access!, res.locals.policy, projectId, id, {
      kind,
      body: res.locals.body,
    });
    ok(res, 'Credential operation completed.', data, kind === 'create' ? 201 : 200);
  };
