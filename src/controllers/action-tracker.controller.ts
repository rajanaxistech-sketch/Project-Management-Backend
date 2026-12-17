import { RequestHandler } from 'express';
import { source } from '../database/data-source';
import { ok } from '../utils/api-response';
import { ApiError } from '../utils/api-error';
import { paginate } from '../utils/pagination';
import { project, write } from '../services/project-access.service';
import * as repo from '../repositories/action-tracker.repository';
import * as service from '../services/action-tracker.service';
import * as excel from '../services/action-tracker-excel.service';
import { parse } from '../utils/action-tracker-excel';
import { Query } from '../validators/action-tracker.validator';
export const guard: RequestHandler = async (req, res, next) => {
  res.locals.duplicateCode = 'ACTION_REFERENCE_ALREADY_EXISTS';
  res.locals.project = await project(req.access!, res.locals.params.projectId);
  next();
};
export const read =
  (
    kind:
      'list' | 'details' | 'settings' | 'history' | 'summary' | 'dropdowns' | 'template' | 'export',
  ): RequestHandler =>
  async (req, res) => {
    const c = repo.context(res.locals.project, req.access!.account.id),
      q: Query = res.locals.query,
      id: string = res.locals.params.id;
    switch (kind) {
      case 'settings':
        return ok(res, 'Tracker settings.', await repo.settings(source.manager, c.project));
      case 'details':
        return ok(res, 'Action details.', await repo.details(source.manager, c, id));
      case 'summary':
        return ok(res, 'Action summary.', await repo.summary(c, q));
      case 'dropdowns':
        return ok(res, 'Tracker options.', await repo.dropdowns(c));
      case 'history':
      case 'list': {
        const { rows, total } =
          kind === 'list' ? await repo.items(source.manager, c, q) : await repo.history(c, id, q);
        return ok(
          res,
          kind === 'list' ? 'Actions.' : 'Action history.',
          rows,
          200,
          paginate(q.page, q.limit, total),
        );
      }
      case 'template':
      case 'export': {
        const filename =
          kind === 'template'
            ? 'action-tracker-template.xlsx'
            : c.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-action-tracker.xlsx';
        const data = await excel.download(c, kind === 'export' ? q : undefined);
        res.attachment(filename).send(data);
      }
    }
  };
export const change =
  (kind: 'settings' | 'create' | 'edit' | 'delete' | 'update', bulk = false): RequestHandler =>
  async (req, res) => {
    const { params, project, policy, body } = res.locals,
      a = req.access!;
    const data = await write<unknown>(a, policy, project.id, async (m) => {
      const c = repo.context(project, a.account.id);
      if (kind === 'settings') return service.configure(m, c, body);
      if (kind === 'create') return service.create(m, c, body);
      const { ids, ...patch } = body ?? {};
      return service.mutate(m, c, bulk ? ids : [params.id], kind === 'delete' ? null : patch, bulk);
    });
    ok(res, 'Action Tracker saved.', data, kind === 'create' || kind === 'update' ? 201 : 200);
  };
export const receive =
  (commit: boolean): RequestHandler =>
  async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Select a workbook.', 'EXCEL_FILE_REQUIRED');
    const parsed = await parse(req.file.buffer, req.file.originalname);
    const { project, body, policy } = res.locals,
      a = req.access!;
    const context = () => repo.context(project, a.account.id);
    if (!commit)
      return ok(
        res,
        'Excel validation completed.',
        await excel.processRows(source.manager, context(), parsed),
      );
    res.locals.importingExcel = true;
    const result = await write(a, policy, project.id, (m) =>
      excel.processRows(m, context(), parsed, body.importMode),
    );
    ok(res, 'Action Tracker imported successfully.', result);
  };
