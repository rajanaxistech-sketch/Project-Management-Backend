import { In } from 'typeorm';
import { ActionTrackerItem } from '../entities/action-tracker.entity';
import { notify } from '../services/notification.service';
import { RequestHandler } from 'express';
import { source } from '../database/data-source';
import { ok } from '../utils/api-response';
import { ApiError } from '../utils/api-error';
import { paginate } from '../utils/pagination';
import { project as currentProject, write } from '../services/project-access.service';
import * as repo from '../repositories/action-tracker.repository';
import * as service from '../services/action-tracker.service';
import * as excel from '../services/action-tracker-excel.service';
import { parse } from '../utils/action-tracker-excel';
import { Query } from '../validators/action-tracker.validator';
export const guard: RequestHandler = async (req, res, next) => {
  res.locals.duplicateCode = 'ACTION_REFERENCE_ALREADY_EXISTS';
  res.locals.project = await currentProject(req.access!, res.locals.params.projectId);
  repo.context(res.locals.project, req.access!);
  next();
};
export const read =
  (
    kind:
      | 'timeline'
      | 'requests'
      | 'request'
      | 'assignees'
      | 'list'
      | 'details'
      | 'settings'
      | 'history'
      | 'summary'
      | 'dropdowns'
      | 'template'
      | 'export',
  ): RequestHandler =>
  async (req, res) => {
    const c = repo.context(res.locals.project, req.access!),
      q: Query = res.locals.query,
      id: string = res.locals.params.id;
    switch (kind) {
      case 'assignees':
        return ok(
          res,
          'Eligible assignees.',
          (await repo.owners(source.manager, c.project.id, q.search)).map(({ id, name, role }) => ({
            id,
            name,
            role: role.name,
          })),
        );
      case 'request':
        return ok(
          res,
          'Re-task details.',
          (
            await repo.requests(
              source.manager,
              c,
              { page: 1, limit: 1 },
              res.locals.params.requestId,
            )
          ).rows[0],
        );
      case 'timeline':
      case 'requests': {
        if (id && kind === 'requests') await repo.details(source.manager, c, id);
        const { rows, total } =
          kind === 'timeline'
            ? await repo.timeline(c, id, q)
            : await repo.requests(source.manager, c, {
                ...res.locals.query,
                ...(id ? { actionId: id } : {}),
              });
        return ok(res, 'History.', rows, 200, paginate(q.page, q.limit, total));
      }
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
            ? 'action-tracker-v5-template.xlsx'
            : c.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-action-tracker.xlsx';
        const data = await excel.download(c, kind === 'export' ? q : undefined);
        res.attachment(filename).send(data);
      }
    }
  };
export const change =
  (kind: 'settings' | 'create' | service.Operation, bulk = false): RequestHandler =>
  async (req, res) => {
    const { params, project, policy, body } = res.locals,
      a = req.access!;
    const data = await write<unknown>(a, policy, project.id, async (m, current) => {
      const c = repo.context(await currentProject(current, project.id), current);
      if (kind === 'settings') return service.configure(m, c, body);
      if (kind === 'create') return service.create(m, c, body);
      if (!bulk) return service.mutate(m, c, params.requestId ?? params.id, kind, body ?? {});
      if (kind === 'assign') {
        for (const { actionId, ...patch } of body.assignments)
          await service.mutate(m, c, actionId, kind, patch, true);
        return { updatedCount: body.assignments.length };
      }
      for (const id of body.ids)
        await service.mutate(m, c, id, kind, { status: body.status }, true);
      return kind === 'delete'
        ? { deletedCount: body.ids.length }
        : { updatedCount: body.ids.length };
    });
    if (bulk && kind === 'assign')
      for (const entry of body.assignments)
        await notify(
          'action-reassigned',
          project.id,
          entry.actionId + '-' + entry.assignedTo,
          entry.assignedTo,
        );
    if (bulk && kind === 'status' && body.status === 'COMPLETED') {
      const rows = await source.manager.findBy(ActionTrackerItem, {
        id: In(body.ids),
        projectId: project.id,
      });
      for (const item of rows)
        if (item.ownerId)
          await notify(
            'action-completed',
            project.id,
            item.id + '-' + item.updatedAt.toISOString(),
            item.ownerId,
          );
    }
    const row = data as {
      id?: string;
      requestedBy?: string;
      updatedAt?: Date;
      assignedTo?: { id: string };
    };
    if (row?.id) {
      if (kind === 'request') await notify('retask-requested', project.id, row.id);
      if ((kind === 'approve' || kind === 'reject') && row.requestedBy)
        await notify(
          kind === 'approve' ? 'retask-approved' : 'retask-rejected',
          project.id,
          row.id,
          row.requestedBy,
        );
      if (body?.assignedTo)
        await notify(
          kind === 'create' ? 'action-assigned' : 'action-reassigned',
          project.id,
          row.id + '-' + row.updatedAt?.toISOString(),
          body.assignedTo,
        );
      if (body?.status === 'COMPLETED' && row.assignedTo)
        await notify(
          'action-completed',
          project.id,
          row.id + '-' + row.updatedAt?.toISOString(),
          row.assignedTo.id,
        );
    }
    ok(
      res,
      'Action Tracker saved.',
      data,
      kind === 'create' || kind === 'update' || kind === 'request' ? 201 : 200,
    );
  };
export const receive =
  (commit: boolean): RequestHandler =>
  async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Select a workbook.', 'EXCEL_FILE_REQUIRED');
    const parsed = await parse(req.file.buffer, req.file.originalname);
    const { project, body, policy } = res.locals,
      a = req.access!;
    const context = () => repo.context(project, a);
    if (!commit)
      return ok(
        res,
        'Excel validation completed.',
        await excel.processRows(source.manager, context(), parsed),
      );
    res.locals.importingExcel = true;
    const result = await write(a, policy, project.id, async (m, current) =>
      excel.processRows(
        m,
        repo.context(await currentProject(current, project.id), current),
        parsed,
        body.importMode,
      ),
    );
    ok(res, 'Action Tracker imported successfully.', result);
  };
