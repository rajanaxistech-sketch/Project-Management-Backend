import { ping } from '../repositories/health.repository';
import { ApiError } from '../utils/api-error';
export async function health() {
  try {
    await ping();
    return { database: 'connected' };
  } catch {
    throw new ApiError(503, 'Database unavailable');
  }
}
