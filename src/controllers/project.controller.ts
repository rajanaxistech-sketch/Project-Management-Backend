import { RequestHandler } from 'express';
import { ok } from '../utils/api-response';
import * as service from '../services/project.service';
export const dropdown: RequestHandler = (req, res) => ok(res, 'Projects', req.access!.projects);
export const list: RequestHandler = async (req, res) => {
  const { data, pagination } = await service.list(res.locals.query);
  ok(res, 'Projects', data, 200, pagination);
};
export const details: RequestHandler = async (req, res) =>
  ok(res, 'Project', await service.details(res.locals.params.id));
export const usage: RequestHandler = async (req, res) =>
  ok(res, 'Project usage', await service.projectUsage(res.locals.params.id));
export const create: RequestHandler = async (req, res) =>
  ok(
    res,
    'Project created successfully.',
    await service.create(req.account!, res.locals.body.name),
    201,
  );
export const change: RequestHandler = async (req, res) => {
  const remove = req.method === 'DELETE';
  const data = await service.change(
    req.account!,
    res.locals.params.id,
    remove ? null : res.locals.body,
  );
  ok(res, remove ? 'Project deleted successfully.' : 'Project updated successfully.', data);
};
