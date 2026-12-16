import { RequestHandler } from 'express';
import { ok } from '../utils/api-response';
export const list: RequestHandler = (req, res) => ok(res, 'Projects', req.access!.projects);
