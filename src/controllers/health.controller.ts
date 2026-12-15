import { RequestHandler } from 'express';
import { health } from '../services/health.service';
import { ok } from '../utils/api-response';
export const check: RequestHandler = async (req, res) => ok(res, 'Healthy', await health());
