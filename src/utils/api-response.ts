import { Response } from 'express';
import { Pagination } from '../interfaces/pagination.interface';
export function ok(
  res: Response,
  message: string,
  data: unknown = null,
  status = 200,
  pagination?: Pagination,
) {
  res.status(status).json({ success: true, message, data, pagination });
}
