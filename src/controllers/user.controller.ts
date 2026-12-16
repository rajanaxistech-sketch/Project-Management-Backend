import { RequestHandler } from 'express';
import * as service from '../services/user.service';
import { ok } from '../utils/api-response';
export const create: RequestHandler = async (req, res) =>
  ok(
    res,
    'User created',
    await service.create(req.account!, res.locals.policy, res.locals.body),
    201,
  );
export const find: RequestHandler = async (req, res) =>
  ok(res, 'User found', await service.find(req.access!, res.locals.params.id));
export const dropdown: RequestHandler = async (req, res) =>
  ok(res, 'Users', await service.dropdown(req.access!));
export const edit =
  (mode: 'edit' | 'profile' | 'delete' = 'edit'): RequestHandler =>
  async (req, res) =>
    ok(
      res,
      mode === 'delete' ? 'User deleted' : 'User updated',
      await service.edit(
        req.account!,
        res.locals.policy,
        mode === 'profile' ? req.account!.id : res.locals.params.id,
        res.locals.body ?? {},
        mode,
      ),
    );
export const list: RequestHandler = async (req, res) => {
  const { data, pagination } = await service.list(req.access!, res.locals.query);
  ok(res, 'Users', data, 200, pagination);
};
