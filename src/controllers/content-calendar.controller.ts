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
        return ok(res, 'Calendar options.', dropdowns);
      case 'summary':
        return ok(res, 'Content summary.', await repo.summary(projectId, q, now));
      case 'calendar':
        return ok(res, 'Content calendar.', await calendar.calendar(projectId, q, now));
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
          ? 'content-calendar-template.xlsx'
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
    res.locals.importingCalendar = true;
    const result = await calendar.write(a, policy, project.id, (m) =>
      excel.processExcel(m, data, true),
    );
    ok(res, 'Excel import completed successfully.', result);
  };
