import { CalendarBatch } from '../entities/calendar-history.entity';
import { replacement, requireAdmin } from '../services/content-calendar-reupload.service';
import { RequestHandler } from 'express';
import { source } from '../database/data-source';
import { ok } from '../utils/api-response';
import { paginate } from '../utils/pagination';
import { ApiError } from '../utils/api-error';
import { dropdowns } from '../constants/content-calendar';
import * as calendar from '../services/content-calendar.service';
import * as excel from '../services/content-calendar-excel.service';
import * as repo from '../repositories/content-calendar.repository';
import { Query } from '../validators/content-calendar.validator';

export const guard: RequestHandler = async (req, res, next) => {
  res.locals.duplicateCode = 'CONTENT_ALREADY_EXISTS';
  res.locals.project = await calendar.project(req.access!, res.locals.params.projectId);
  next();
};
export const read =
  (
    kind: 'list' | 'details' | 'dropdowns' | 'summary' | 'calendar' | 'template' | 'export',
  ): RequestHandler =>
  async (req, res) => {
    const { id: projectId, name } = res.locals.project;
    const q: Query = res.locals.query;
    const now = new Date();
    const a = req.access!;
    switch (kind) {
      case 'dropdowns':
        return ok(res, 'Calendar options.', {
          ...dropdowns,
          canImportExcel: a.permissions.includes('project.content_calendar.create'),
          canExportExcel: true,
          canReuploadExcel: a.isSuperAdmin,
          canViewReuploadHistory: a.isSuperAdmin,
        });
      case 'summary':
        return ok(res, 'Content summary.', await repo.summary(projectId, q, now));
      case 'calendar':
        return ok(res, 'Content calendar.', await calendar.calendar(projectId, q, now, a));
      case 'details':
        return ok(
          res,
          'Content details.',
          calendar.dto(
            (await repo.records(source.manager, projectId, [res.locals.params.id]))[0],
            a,
          ),
        );
      case 'list': {
        const [items, total] = await repo
          .ordered(projectId, q, now)
          .skip((q.page - 1) * q.limit)
          .take(q.limit)
          .getManyAndCount();
        return ok(
          res,
          'Calendar content.',
          items.map((c) => calendar.dto(c, a, now)),
          200,
          paginate(q.page, q.limit, total),
        );
      }
      case 'template':
      case 'export': {
        const template = kind === 'template';
        const rows = template
          ? []
          : await repo.ordered(projectId, q, now, true).take(1001).getMany();
        const range = template
          ? ''
          : [q.fromDate ?? rows[0]?.publishDate, q.toDate ?? rows.at(-1)?.publishDate]
              .filter(Boolean)
              .join(' to ');
        const filename = template
          ? 'content-calendar-v8-template.xlsx'
          : String(name)
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-') +
            '-content-calendar' +
            (range ? '-' + range.replaceAll(' ', '-') : '') +
            '.xlsx';
        const data = await excel.workbook(name, rows, range);
        res.attachment(filename).send(Buffer.from(data));
      }
    }
  };
export const change =
  (kind: 'create' | 'edit' | 'move' | 'status' | 'delete', multiple = false): RequestHandler =>
  async (req, res) => {
    const a = req.access!,
      { params, body, policy } = res.locals;
    const id: string = params.projectId;
    const data = await calendar.write<unknown>(a, policy, id, async (m) => {
      if (kind === 'create') return calendar.create(m, a, id, body);
      const ids = multiple ? body.ids : [params.id];
      return calendar.mutate(
        m,
        a,
        id,
        ids,
        kind === 'delete' ? { kind } : { kind, value: body },
        multiple,
      );
    });
    ok(
      res,
      'Content ' +
        {
          create: 'created',
          edit: 'updated',
          move: 'rescheduled',
          status: 'status updated',
          delete: 'deleted',
        }[kind] +
        '.',
      data,
      kind === 'create' ? 201 : 200,
    );
  };
export const receive =
  (commit: boolean): RequestHandler =>
  async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Select a workbook.', 'EXCEL_FILE_REQUIRED');
    const a = req.access!,
      { project, body, policy } = res.locals;
    const data = await excel.parseExcel(
      req.file.buffer,
      body,
      project.id,
      a.account.id,
      req.file.originalname,
    );
    if (!commit)
      return ok(
        res,
        'Excel validation completed.',
        await excel.processExcel(source.manager, data, false),
      );
    res.locals.importingExcel = true;
    const result = await calendar.write(a, policy, project.id, (m) =>
      excel.processExcel(m, data, true),
    );
    ok(res, 'Excel import completed successfully.', result);
  };

export const admin: RequestHandler = (req, res, next) => {
  requireAdmin(req.access!);
  next();
};
export const replace =
  (commit: boolean): RequestHandler =>
  async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Select a workbook.', 'EXCEL_FILE_REQUIRED');
    const { project, policy, body } = res.locals;
    try {
      const result = await replacement(req.access!, policy, project.id, req.file, body, commit);
      ok(
        res,
        commit ? 'Content Calendar replaced successfully.' : 'Review replacement impact.',
        result,
      );
    } catch (e) {
      if (e instanceof ApiError || !commit) throw e;
      throw new ApiError(500, 'Calendar replacement failed.', 'CONTENT_CALENDAR_REUPLOAD_FAILED');
    }
  };
export const history: RequestHandler = async (req, res) => {
  const { project, params, query } = res.locals;
  const b = source
    .createQueryBuilder(CalendarBatch, 'b')
    .where({ projectId: project.id, operation: 'REPLACE' });
  if (params.id) {
    const batch = await b.andWhere({ id: params.id }).getOne();
    if (!batch)
      throw new ApiError(404, 'Replacement not found.', 'CONTENT_CALENDAR_REUPLOAD_NOT_FOUND');
    return ok(res, 'Replacement details.', batch);
  }
  const { page, limit, fromDate, toDate, performedBy, status } = query;
  if (performedBy) b.andWhere({ performedBy });
  if (status) b.andWhere({ status });
  if (fromDate) b.andWhere('b.createdAt>=:start', { start: new Date(fromDate) });
  if (toDate) b.andWhere('b.createdAt<:end', { end: new Date(Date.parse(toDate) + 86400000) });
  const [items, total] = await b
    .orderBy('b.createdAt', 'DESC')
    .addOrderBy('b.id', 'DESC')
    .skip((page - 1) * limit)
    .take(limit)
    .getManyAndCount();
  ok(res, 'Replacement history.', items, 200, paginate(page, limit, total));
};
