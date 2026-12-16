import { RequestHandler } from 'express';
import { menus } from '../services/access.service';
import { ok } from '../utils/api-response';
export const catalog: RequestHandler = (req, res) =>
  ok(res, 'Available permissions', menus(req.access!, true));
export const mine: RequestHandler = (req, res) => ok(res, 'Permissions', req.access!.permissions);
export const hierarchy: RequestHandler = (req, res) => ok(res, 'Menus', menus(req.access!));
