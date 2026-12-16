import type { EntityManager } from 'typeorm';
import { APP_ENV } from '../config/env';
export const sqlServer = APP_ENV === 'local';
export const timestamp = sqlServer ? 'datetimeoffset' : 'timestamptz';
export const uuid = sqlServer ? 'uniqueidentifier' : 'uuid';
export async function lockAccess(m: EntityManager) {
  if (!sqlServer) return m.query('SELECT pg_advisory_xact_lock(48215)');
  await m.query(`DECLARE @result int;
 EXEC @result = sys.sp_getapplock @Resource='pms.access', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000;
 IF @result < 0 THROW 50001, 'Access lock unavailable', 1;`);
}
