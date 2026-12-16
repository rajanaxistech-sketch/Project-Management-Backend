import { PAGE_SIZE } from '../constants/app.constants';
import { Pagination } from '../interfaces/pagination.interface';
export function paginate(page: number, limit: number, total: number): Pagination {
  return { page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function pageSize(limit?: number) {
  if (limit) return limit;
  const { getSetting } = await import('../repositories/setting.repository');
  const n = Number(await getSetting('DEFAULT_PAGE_SIZE'));
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : PAGE_SIZE;
}
export function term(s: string) {
  return '%' + s.toLowerCase().replace(/[!%_\[]/g, (c) => '!' + c) + '%';
}
