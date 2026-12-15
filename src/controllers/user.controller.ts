import { RequestHandler } from 'express';
import * as service from '../services/user.service';
import { ok } from '../utils/api-response';
export const create: RequestHandler = async (req, res) =>
  ok(res, 'User created', await service.create(res.locals.body), 201);
export const find: RequestHandler = async (req, res) =>
  ok(res, 'User found', await service.find(res.locals.params.id));
export const edit: RequestHandler = async (req, res) =>
  ok(res, 'User updated', await service.edit(res.locals.params.id, res.locals.body));
export const roles: RequestHandler = async (req, res) =>
  ok(res, 'Roles', await service.listRoles());
export const list: RequestHandler = async (req, res) => {
  const { data, pagination } = await service.list(res.locals.query);
  ok(res, 'Users', data, 200, pagination);
};
