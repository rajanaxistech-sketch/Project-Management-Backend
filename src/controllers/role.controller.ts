import { RequestHandler } from 'express';
import { source } from '../database/data-source';
import * as service from '../services/role.service';
import { listRoles, findRole, describe } from '../repositories/role.repository';
import { Role } from '../entities/role.entity';
import { roleInfo } from '../utils/profile';
import { ok } from '../utils/api-response';
export const list: RequestHandler = async (req, res) => {
  const { data, pagination } = await listRoles(res.locals.query);
  ok(res, 'Roles', data, 200, pagination);
};
export const legacy: RequestHandler = async (req, res) =>
  ok(res, 'Roles', (await source.manager.find(Role, { order: { name: 'ASC' } })).map(roleInfo));
export const dropdown: RequestHandler = async (req, res) =>
  ok(res, 'Roles', await service.dropdown(req.access!));
export const find: RequestHandler = async (req, res) =>
  ok(res, 'Role', await describe(await findRole(res.locals.params.id), source.manager));
export const permissions: RequestHandler = async (req, res) =>
  ok(res, 'Role permissions', await service.permissions(res.locals.params.id));
export const change: RequestHandler = async (req, res) => {
  const id = res.locals.params?.id,
    remove = req.method === 'DELETE';
  ok(
    res,
    remove ? 'Role deleted' : id ? 'Role updated' : 'Role created',
    await service.change(req.account!, res.locals.policy, id, res.locals.body ?? {}, remove),
    id ? 200 : 201,
  );
};
