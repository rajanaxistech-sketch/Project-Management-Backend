import { RequestHandler } from 'express';
import { DocumentFolder } from '../entities/document.entity';
import { Library, files, info } from '../services/document-library.service';
import { project } from '../services/project-access.service';
import { source } from '../database/data-source';
import * as reads from '../repositories/document-library.repository';
import { send, zip } from '../services/document-download.service';
import { receive } from '../middlewares/document-upload.middleware';
import { configuration } from '../constants/document-types';
import { ok } from '../utils/api-response';
import * as v from '../validators/document-library.validator';
import { uuid } from '../validators/common.validator';

export const guard: RequestHandler = async (req, res, next) => {
  res.locals.validationCode = 'INVALID_REQUEST';
  res.locals.projectId = uuid.parse(req.params.projectId);
  await project(req.access!, res.locals.projectId);
  next();
};
type Action =
  | 'combined'
  | 'search'
  | 'summary'
  | 'configuration'
  | 'activity'
  | 'folders'
  | 'tree'
  | 'details'
  | 'breadcrumbs'
  | 'create'
  | 'renameFolder'
  | 'moveFolder'
  | 'deleteFolder'
  | 'files'
  | 'file'
  | 'upload'
  | 'replace'
  | 'edit'
  | 'move'
  | 'delete'
  | 'preview'
  | 'download'
  | 'trash'
  | 'restore'
  | 'purge'
  | 'bulkMove'
  | 'bulkDelete'
  | 'zip';
export const handle =
  (action: Action): RequestHandler =>
  async (req, res) => {
    const lib = new Library(req.access!, res.locals.policy, res.locals.projectId);
    const pid = lib.projectId;
    const id = req.params.id ? uuid.parse(req.params.id) : '';
    const b = req.body;
    const q = v.query.parse(req.query);
    res.locals.duplicateCode =
      action === 'restore'
        ? 'RESTORE_NAME_CONFLICT'
        : action.includes('Folder') || action === 'create'
          ? 'FOLDER_ALREADY_EXISTS'
          : 'FILE_ALREADY_EXISTS';
    const reply = (data: unknown, status = 200) =>
      ok(res, 'Document Library request completed.', data, status);
    switch (action) {
      case 'configuration':
        return reply(configuration);
      case 'summary':
        return reply(await reads.summary(pid));
      case 'combined':
      case 'search':
      case 'files':
      case 'folders':
      case 'activity':
      case 'trash': {
        const result =
          action === 'activity' ? await reads.history(pid, q) : await reads.listing(lib, q, action);
        return ok(res, 'Records retrieved.', result.data, 200, result.pagination);
      }
      case 'tree':
      case 'details':
      case 'breadcrumbs':
        return reply(await reads.folders(pid, id, q, action));
      case 'file': {
        const [row] = await files(source.manager, pid, [id]);
        if (row.folderId)
          row.folder = await source.manager.findOneByOrFail(DocumentFolder, {
            projectId: pid,
            id: row.folderId,
          });
        return reply(info(row, lib.download));
      }
      case 'create': {
        const { parentFolderId, ...data } = v.create.parse(b);
        return reply(await lib.changeFolder(undefined, data, parentFolderId), 201);
      }
      case 'renameFolder':
        return reply(await lib.changeFolder(id, v.edit.parse(b)));
      case 'moveFolder':
        return reply(await lib.changeFolder(id, {}, v.move.parse(b).destinationFolderId));
      case 'deleteFolder':
        return reply(await lib.trash([], id));
      case 'upload':
      case 'replace': {
        const replacing = action === 'replace';
        if (replacing) await files(source.manager, pid, [id]);
        const result = await receive(req, res, replacing, (input) =>
          lib.upload(input, (replacing ? v.replace : v.upload).parse(req.body), id || undefined),
        );
        return reply(result, replacing ? 200 : 201);
      }
      case 'edit':
        return reply((await lib.changeFiles([id], v.edit.parse(b)))[0]);
      case 'move':
        return reply((await lib.changeFiles([id], {}, v.move.parse(b).destinationFolderId))[0]);
      case 'delete':
        return reply(await lib.trash([id]));
      case 'preview':
      case 'download':
        return send(lib, id, req, res, action === 'preview');
      case 'restore':
        return reply(await lib.restore(v.restore.parse(b)));
      case 'purge':
        return reply(await lib.purge(v.purge.parse(b)));
      case 'bulkMove': {
        const { fileIds, destinationFolderId } = v.bulk.extend(v.move.shape).parse(b);
        return reply(await lib.changeFiles(fileIds, {}, destinationFolderId));
      }
      case 'bulkDelete':
        return reply(await lib.trash(v.bulk.parse(b).fileIds));
      case 'zip':
        return zip(lib, v.bulk.parse(b).fileIds, res);
    }
  };
