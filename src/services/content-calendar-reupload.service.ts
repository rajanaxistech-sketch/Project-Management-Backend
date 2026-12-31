import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { EntityManager, In, IsNull } from 'typeorm';
import { appConfig } from '../config/env';
import { CalendarBatch, CalendarEvent } from '../entities/calendar-history.entity';
import { ContentCalendar as Content } from '../entities/content-calendar.entity';
import { Approval } from '../entities/work.entity';
import { ApiError } from '../utils/api-error';
import { logger } from '../utils/logger';
import { Access, Policy } from '../interfaces/access.interface';
import { audit, write, project } from './content-calendar.service';
import { parseExcel, processExcel } from './content-calendar-excel.service';
import { primaryStatuses, formats } from '../constants/content-calendar';
import { reupload } from '../validators/content-calendar.validator';

function fail(status: number, code: string, message: string): never {
  throw new ApiError(status, message, 'CONTENT_CALENDAR_' + code);
}
export function requireAdmin(a: Access) {
  if (!a.isSuperAdmin) fail(403, 'REUPLOAD_FORBIDDEN', 'Super Admin required.');
}
type Parsed = Awaited<ReturnType<typeof parseExcel>>;
function distribution(data: Parsed, field: 'status' | 'format', values: readonly string[]) {
  const counts: Record<string, number> = {};
  const key = (s: string) => s.toLowerCase().replace(/_./g, (c) => c[1].toUpperCase());
  for (const v of values) counts[key(v)] = 0;
  for (const { candidate } of data.rows)
    if (candidate) {
      const k = key(candidate[field]);
      counts[k] = (counts[k] ?? 0) + 1;
    }
  return counts;
}
async function snapshot(m: EntityManager, projectId: string) {
  const rows = await m.find(Content, {
    where: { projectId, isActive: true },
    select: { id: true, projectId: true, updatedAt: true, status: true, publishedAt: true },
    order: { id: 'ASC' },
  });
  const approvals = await m
    .createQueryBuilder(Approval, 'a')
    .innerJoin(
      Content,
      'c',
      'c.id=a.resourceId AND c.projectId=a.projectId AND c.isActive=:active',
      { active: true },
    )
    .where({ projectId, module: 'CONTENT_CALENDAR' })
    .select(['a.id', 'a.status', 'a.updatedAt'])
    .orderBy('a.id')
    .getMany();
  // Every calendar write appends an event, including same-millisecond edits and deletions.
  const events = await m.countBy(CalendarEvent, { projectId });
  const revision = createHash('sha256')
    .update(JSON.stringify([events, rows, approvals]))
    .digest('base64url');
  return {
    rows,
    pending: approvals.filter((r) => r.status === 'PENDING').map((r) => r.id),
    revision,
  };
}
export async function replacement(
  a: Access,
  policy: Policy,
  projectId: string,
  file: Express.Multer.File,
  body: Record<string, string>,
  commit: boolean,
) {
  requireAdmin(a);
  const { previewToken, confirmReplacement, ...raw } = body;
  if (commit && confirmReplacement !== 'true')
    fail(400, 'CONFIRMATION_REQUIRED', 'Explicit replacement confirmation required.');
  if (commit && !previewToken) fail(400, 'PREVIEW_REQUIRED', 'Preview the workbook first.');
  const options = reupload.parse(raw);
  const fileChecksum = createHash('sha256').update(file.buffer).digest('hex');
  const data = await parseExcel(file.buffer, options, projectId, a.account.id, file.originalname);
  let failure: Omit<CalendarBatch, 'actor' | 'project' | 'createdAt'> | undefined;
  try {
    return await write(a, policy, projectId, async (m, current) => {
      requireAdmin(current);
      const p = await project(current, projectId);
      const { rows, pending, revision } = await snapshot(m, projectId);
      const previousRecords = rows.length;
      const sign = (payload: string) =>
        createHmac('sha256', appConfig().JWT_SECRET)
          .update(
            JSON.stringify([
              'calendar-v8-replace',
              current.account.id,
              p.companyId,
              projectId,
              options,
              payload,
            ]),
          )
          .digest('base64url');
      if (!commit) {
        const report = await processExcel(m, data, false, true);
        const canReupload = report.validRows > 0 && report.validRows === report.totalRows;
        const payload = [randomUUID(), Date.now() + 900000, fileChecksum, revision].join('.');
        return {
          ...report,
          canImport: canReupload,
          projectId,
          projectName: p.name,
          operation: 'REPLACE',
          existingRecords: previousRecords,
          existingPublishedRecords: rows.filter((r) => r.status === 'PUBLISHED').length,
          pendingApprovalsAffected: pending.length,
          incomingRecords: report.totalRows,
          validRecords: report.validRows,
          invalidRecords: report.invalidRows,
          duplicateRecords: report.duplicateRows,
          recordsToArchive: previousRecords,
          recordsToInsert: report.validRows,
          finalActiveRecords: canReupload ? report.validRows : null,
          canReupload,
          requiresConfirmation: true,
          previewToken: canReupload ? payload + '.' + sign(payload) : null,
          statusSummary: distribution(data, 'status', primaryStatuses),
          formatSummary: distribution(data, 'format', formats),
          replacementWarning:
            'All active project posts will be archived and pending approvals withdrawn.',
        };
      }
      const [id, expires, checksum, expected, signature, ...extra] = previewToken.split('.');
      const payload = [id, expires, checksum, expected].join('.');
      if (
        extra.length ||
        !signature ||
        Buffer.byteLength(signature) !== 43 ||
        !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(payload)))
      )
        fail(
          409,
          'PREVIEW_REQUIRED',
          'Preview does not match this administrator, project or options.',
        );
      if (+expires <= Date.now()) fail(409, 'PREVIEW_EXPIRED', 'Preview expired.');
      if (checksum !== fileChecksum) fail(409, 'FILE_MISMATCH', 'Workbook changed since preview.');
      if (expected !== revision || (await m.existsBy(CalendarBatch, { id })))
        fail(409, 'PREVIEW_OUTDATED', 'Calendar changed. Preview again.');
      const validation = await processExcel(m, data, false, true);
      if (!validation.validRows || validation.validRows !== validation.totalRows)
        throw new ApiError(
          422,
          'Replacement requires all rows to be valid.',
          'EXCEL_INVALID_ROWS',
          validation,
        );
      const user = current.account.id,
        now = new Date();
      const batch = {
        id,
        projectId,
        operation: 'REPLACE',
        performedBy: user,
        fileName: file.originalname.split(/[\\/]/).pop()!.slice(-255),
        fileChecksum,
        previousRecords,
        archivedRecords: previousRecords,
        insertedRecords: data.rows.length,
        finalActiveRecords: data.rows.length,
        withdrawnApprovals: pending.length,
        status: 'SUCCESS',
      };
      failure = {
        ...batch,
        id: randomUUID(),
        status: 'FAILED',
        archivedRecords: 0,
        insertedRecords: 0,
        withdrawnApprovals: 0,
        finalActiveRecords: previousRecords,
      };
      await m.insert(CalendarBatch, batch);
      const archived = await m.update(
        Content,
        { projectId, isActive: true, deletedAt: IsNull() },
        { deletedAt: now, deletedBy: user, updatedBy: user },
      );
      if (archived.affected !== previousRecords)
        fail(409, 'PREVIEW_OUTDATED', 'Active calendar changed.');
      await audit(m, rows, user, 'ARCHIVE', id);
      for (let i = 0; i < pending.length; i += 500) {
        const ids = pending.slice(i, i + 500);
        const result = await m.update(
          Approval,
          { projectId, module: 'CONTENT_CALENDAR', status: 'PENDING', id: In(ids) },
          {
            status: 'WITHDRAWN',
            reviewedAt: now,
            reviewedBy: user,
            reviewRemarks: 'Superseded by calendar replacement ' + id,
          },
        );
        if (result.affected !== ids.length) fail(409, 'PREVIEW_OUTDATED', 'Approval changed.');
      }
      const result = await processExcel(m, data, true, true, id);
      if (
        !('importedRows' in result) ||
        result.importedRows !== data.rows.length ||
        (await m.countBy(Content, { projectId, isActive: true })) !== data.rows.length
      )
        fail(500, 'REUPLOAD_FAILED', 'Replacement count mismatch.');
      return { ...batch, reuploadId: id };
    });
  } catch (error) {
    // Only log execution failures after rollback. Invalid previews never create batches.
    if (failure) {
      const attempt = failure;
      try {
        await write(a, policy, projectId, async (m, current) => {
          requireAdmin(current);
          await m.insert(CalendarBatch, attempt);
        });
      } catch (historyErr) {
        logger.error('CONTENT_CALENDAR', 'Calendar failure history unavailable', {
          projectId,
          err: historyErr,
        });
      }
    }
    throw error;
  }
}
