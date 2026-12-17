import { randomUUID } from 'node:crypto';
import { EntityManager, In, IsNull, Not } from 'typeorm';
import {
  DocumentFile as File,
  DocumentFolder as Folder,
  DocumentActivity as Activity,
  DocumentCleanup,
} from '../entities/document.entity';
import { Access, Policy } from '../interfaces/access.interface';
import { source } from '../database/data-source';
import { documentKey } from '../constants/permissions';
import { storage } from '../config/env';
import { limits, formats } from '../constants/document-types';
import { ApiError } from '../utils/api-error';
import { cleanName, extensionOf, inspect } from '../utils/document-validation';
import { write } from './project-access.service';
import * as store from './document-storage.service';

type Selection = { fileIds: string[]; folderIds: string[]; destinationFolderId?: string | null };
type Details = { name?: string; description?: string | null };
export function brief(folder?: Folder | null) {
  return folder ? { id: folder.id, name: folder.name } : null;
}
export function info(item: File | Folder, download = false, admin = false) {
  const {
    id,
    name,
    projectId,
    description,
    createdAt,
    updatedAt,
    updatedBy,
    deletedAt,
    deletedBy,
    purging,
  } = item;
  const common = {
    id,
    name,
    projectId,
    description,
    createdAt,
    updatedAt,
    updatedBy,
    ...(deletedAt
      ? { deletedAt, deletedBy, canRestore: !purging, canPermanentlyDelete: admin, purging }
      : {}),
  };
  if ('folderId' in item) {
    const {
      folderId,
      originalName,
      extension,
      fileType,
      mimeType,
      fileSize,
      uploadedBy,
      checksum,
    } = item;
    return {
      ...common,
      folderId,
      folder: brief(item.folder),
      originalName,
      extension,
      fileType,
      mimeType,
      fileSize,
      uploadedBy,
      checksum,
      canPreview: download && !deletedAt && !!formats.get(extension)?.canPreview,
      canDownload: download && !deletedAt,
    };
  }
  return {
    ...common,
    parentFolderId: item.parentFolderId,
    parentFolder: brief(item.parent),
    createdBy: item.createdBy,
  };
}
export function activity(
  m: EntityManager,
  projectId: string,
  performedBy: string,
  action: string,
  item?: File | Folder,
  metadata?: Record<string, string | number | null>,
) {
  return m.save(Activity, {
    projectId,
    performedBy,
    action,
    metadata,
    ...(item && 'folderId' in item
      ? { fileId: item.id, folderId: item.folderId ?? undefined }
      : { folderId: item?.id }),
  });
}
export async function folder(m: EntityManager, projectId: string, id: string) {
  const f = await m.findOneBy(Folder, { projectId, id });
  if (!f) throw new ApiError(404, 'Folder not found.', 'FOLDER_NOT_FOUND');
  return f;
}
export async function files(m: EntityManager, projectId: string, ids: string[]) {
  const rows = await m.findBy(File, { projectId, id: In(ids) });
  if (!ids.length || rows.length !== ids.length)
    throw new ApiError(404, 'File not found.', 'FILE_NOT_FOUND');
  return rows;
}
export function ancestry(rows: Folder[], id: string | null) {
  const map = new Map(rows.map((r) => [r.id, r])),
    chain: Folder[] = [];
  const seen = new Set<string>();
  while (id) {
    const f = map.get(id);
    if (!f) throw new ApiError(409, 'Parent unavailable.', 'INVALID_PARENT_FOLDER');
    if (seen.has(id)) throw new ApiError(409, 'Circular reference.', 'CIRCULAR_FOLDER_REFERENCE');
    seen.add(id);
    chain.unshift(f);
    id = f.parentFolderId;
  }
  return chain;
}
export function subtree(rows: Folder[], id: string) {
  const ids = new Set([id]);
  let depth = 1,
    parents = new Set([id]);
  while (parents.size) {
    const next = new Set(
      rows.filter((r) => r.parentFolderId && parents.has(r.parentFolderId)).map((r) => r.id),
    );
    for (const key of next) {
      if (ids.has(key)) throw new ApiError(409, 'Circular reference.', 'CIRCULAR_FOLDER_REFERENCE');
      ids.add(key);
    }
    if (next.size) depth++;
    parents = next;
  }
  return { ids: [...ids], depth };
}
export function checkMove(rows: Folder[], destination: string | null, id?: string) {
  const parents = ancestry(rows, destination);
  if (id && parents.some((p) => p.id === id))
    throw new ApiError(409, 'Cannot move into own subtree.', 'CIRCULAR_FOLDER_REFERENCE');
  if (parents.length + (id ? subtree(rows, id).depth : 1) > limits.maxFolderDepth)
    throw new ApiError(409, 'Folder depth exceeded.', 'FOLDER_DEPTH_EXCEEDED');
}
const keyOf = ({ storageKey, storageProvider }: store.Stored) => ({ storageKey, storageProvider });
export class Library {
  constructor(
    readonly access: Access,
    readonly policy: Policy,
    readonly projectId: string,
  ) {}
  get actor() {
    return this.access.account.id;
  }
  get download() {
    return this.access.permissions.includes(documentKey + '.download');
  }
  run<T>(fn: (m: EntityManager) => Promise<T>) {
    return write(this.access, this.policy, this.projectId, fn);
  }
  log(
    m: EntityManager,
    action: string,
    item?: Folder | File,
    metadata?: Record<string, string | number | null>,
  ) {
    return activity(m, this.projectId, this.actor, action, item, metadata);
  }
  async destination(m: EntityManager, id: string | null, restore = false) {
    if (id && !(await m.existsBy(Folder, { projectId: this.projectId, id })))
      throw new ApiError(
        restore ? 409 : 404,
        'Choose an available destination.',
        restore ? 'RESTORE_PARENT_UNAVAILABLE' : 'INVALID_DESTINATION_FOLDER',
      );
  }
  changeFolder(id: string | undefined, b: Details, destination?: string | null) {
    const projectId = this.projectId;
    return this.run(async (m) => {
      const old = id ? await folder(m, projectId, id) : undefined;
      const parentFolderId =
        destination === undefined ? (old?.parentFolderId ?? null) : destination;
      if (!old || destination !== undefined) {
        await this.destination(m, parentFolderId);
        checkMove(await m.findBy(Folder, { projectId }), parentFolderId, id);
      }
      const name = cleanName(b.name ?? old!.name, true);
      const data = { ...b, name, normalizedName: name.toLowerCase(), parentFolderId };
      if (id) await m.update(Folder, { id, projectId }, { ...data, updatedBy: this.actor });
      else {
        id = randomUUID();
        await m.insert(Folder, { ...data, id, projectId, createdBy: this.actor });
      }
      const row = await folder(m, projectId, id);
      await this.log(
        m,
        !old ? 'FOLDER_CREATED' : destination !== undefined ? 'FOLDER_MOVED' : 'FOLDER_UPDATED',
        row,
        { parentFolderId },
      );
      return info(row);
    });
  }
  changeFiles(ids: string[], b: Details, destination?: string | null) {
    const projectId = this.projectId;
    return this.run(async (m) => {
      const rows = await files(m, projectId, ids);
      if (destination !== undefined) await this.destination(m, destination);
      for (const row of rows) {
        const name = cleanName(b.name ?? row.name);
        if (extensionOf(name) !== row.extension)
          throw new ApiError(422, 'Preserve the file extension.', 'INVALID_FILE_NAME');
        const data = {
          ...b,
          name,
          normalizedName: name.toLowerCase(),
          folderId: destination === undefined ? row.folderId : destination,
          updatedBy: this.actor,
        };
        await m.update(File, { projectId, id: row.id }, data);
        await this.log(
          m,
          destination === undefined ? 'FILE_UPDATED' : 'FILE_MOVED',
          Object.assign(row, data),
        );
      }
      const changed = await files(m, projectId, ids);
      return changed.map((r) => info(r, this.download));
    });
  }
  async upload(
    input: Express.Multer.File[],
    b: { folderId?: string | null; description?: string | null },
    id?: string,
  ) {
    const projectId = this.projectId,
      folderId = b.folderId ?? null;
    const existing = id ? (await files(source.manager, projectId, [id]))[0] : undefined;
    if (!id) await this.destination(source.manager, folderId);
    const prepared: (Awaited<ReturnType<typeof inspect>> & store.Stored)[] = [];
    for (const file of input) {
      const meta = await inspect(file);
      if (existing && existing.extension !== meta.extension)
        throw new ApiError(415, 'Replacement must have the same extension.', 'INVALID_FILE_TYPE');
      prepared.push({
        ...meta,
        storageProvider: storage.STORAGE_DRIVER === 's3' ? ('S3' as const) : ('LOCAL' as const),
        storageKey: 'projects/' + projectId + '/documents/' + randomUUID() + '.' + meta.extension,
      });
    }
    if (new Set(prepared.map((p) => p.originalName.toLowerCase())).size !== prepared.length)
      throw new ApiError(409, 'Duplicate file name.', 'FILE_ALREADY_EXISTS');
    const keys = prepared.map(keyOf);
    await source.manager.insert(DocumentCleanup, keys);
    const retired: store.Stored[] = [];
    try {
      for (const [i, p] of prepared.entries()) await store.put(p, input[i].path, p.fileSize);
      const result = await this.run(async (m) => {
        const ids: string[] = [];
        if (id) {
          const [old] = await files(m, projectId, [id]);
          if (old.extension !== prepared[0].extension)
            throw new ApiError(
              415,
              'Replacement must have the same extension.',
              'INVALID_FILE_TYPE',
            );
          retired.push(keyOf(old));
          await m.insert(DocumentCleanup, retired);
          await m.update(
            File,
            { projectId, id },
            { ...prepared[0], description: b.description, updatedBy: this.actor },
          );
          ids.push(id);
        } else {
          await this.destination(m, folderId);
          for (const p of prepared) {
            const newId = randomUUID(),
              name = p.originalName;
            await m.insert(File, {
              ...p,
              id: newId,
              projectId,
              folderId,
              name,
              normalizedName: name.toLowerCase(),
              description: b.description,
              uploadedBy: this.actor,
            });
            ids.push(newId);
          }
        }
        await m.delete(DocumentCleanup, { storageKey: In(keys.map((k) => k.storageKey)) });
        const rows = await files(m, projectId, ids);
        for (const row of rows) await this.log(m, id ? 'FILE_REPLACED' : 'FILE_UPLOADED', row);
        return rows.map((row) => info(row, this.download));
      });
      await store.cleanup(retired);
      return id ? result[0] : { uploadedCount: result.length, files: result };
    } catch (e) {
      await store.cleanup(keys);
      throw e;
    }
  }
  trash(fileIds: string[], folderId?: string) {
    const projectId = this.projectId;
    return this.run(async (m) => {
      const folders: Folder[] = [],
        targets: File[] = [];
      if (folderId) {
        const all = await m.findBy(Folder, { projectId });
        if (!all.some((r) => r.id === folderId))
          throw new ApiError(404, 'Folder not found.', 'FOLDER_NOT_FOUND');
        const ids = new Set(subtree(all, folderId).ids);
        folders.push(...all.filter((f) => ids.has(f.id)));
        targets.push(
          ...(await m.findBy(File, { projectId })).filter((f) => f.folderId && ids.has(f.folderId)),
        );
      } else targets.push(...(await files(m, projectId, fileIds)));
      const batch = randomUUID(),
        deletedAt = new Date();
      for (const row of [...folders, ...targets]) {
        const patch = {
          deletedBy: this.actor,
          deletedAt,
          deletionBatchId: folderId ? batch : randomUUID(),
          deletionRoot: !folderId || row.id === folderId,
        };
        if ('folderId' in row) await m.update(File, { projectId, id: row.id }, patch);
        else await m.update(Folder, { projectId, id: row.id }, patch);
        await this.log(m, 'folderId' in row ? 'FILE_DELETED' : 'FOLDER_DELETED', row);
      }
      return { fileCount: targets.length, folderCount: folders.length };
    });
  }
  // Only deletion roots may be selected. Membership is immutable across retries.
  async batches(m: EntityManager, b: Selection) {
    const projectId = this.projectId;
    const where = { projectId, deletionRoot: true, deletedAt: Not(IsNull()) };
    const roots = [
      ...(await m.find(Folder, { where: { ...where, id: In(b.folderIds) }, withDeleted: true })),
      ...(await m.find(File, { where: { ...where, id: In(b.fileIds) }, withDeleted: true })),
    ];
    if (roots.length !== b.fileIds.length + b.folderIds.length)
      throw new ApiError(404, 'Select deleted top-level entries.', 'DOCUMENT_NOT_FOUND');
    const options = {
      where: {
        projectId,
        deletionBatchId: In(roots.map((r) => r.deletionBatchId!)),
        deletedAt: Not(IsNull()),
      },
      withDeleted: true,
    };
    const folders = await m.find(Folder, options),
      targets = await m.find(File, options);
    return { roots, folders, targets };
  }
  restore(b: Selection) {
    const projectId = this.projectId;
    return this.run(async (m) => {
      const { roots, folders, targets } = await this.batches(m, b);
      if (roots.some((r) => r.purging))
        throw new ApiError(409, 'Purge already started.', 'PERMANENT_DELETE_RESTRICTED');
      const active = await m.findBy(Folder, { projectId });
      for (const root of roots) {
        const parent =
          b.destinationFolderId === undefined
            ? 'folderId' in root
              ? root.folderId
              : root.parentFolderId
            : b.destinationFolderId;
        await this.destination(m, parent, true);
        if (!('folderId' in root)) checkMove([...active, ...folders], parent, root.id);
      }
      for (const row of [...folders, ...targets]) {
        const patch = {
          deletedBy: null,
          deletedAt: null,
          deletionBatchId: null,
          deletionRoot: false,
          updatedBy: this.actor,
        };
        const dest = row.deletionRoot ? b.destinationFolderId : undefined;
        if ('folderId' in row)
          await m.update(File, { projectId, id: row.id }, { ...patch, folderId: dest });
        else await m.update(Folder, { projectId, id: row.id }, { ...patch, parentFolderId: dest });
        await this.log(m, 'folderId' in row ? 'FILE_RESTORED' : 'FOLDER_RESTORED', row);
      }
      return { fileCount: targets.length, folderCount: folders.length };
    });
  }
  async purge(b: Selection) {
    const projectId = this.projectId;
    if (!this.access.isSuperAdmin)
      throw new ApiError(403, 'Super Admin required.', 'PERMANENT_DELETE_RESTRICTED');
    const objects = await this.run(async (m) => {
      const { folders, targets } = await this.batches(m, b);
      if (folders.length) {
        const parents = new Map(folders.map((f) => [f.id, f.deletionBatchId]));
        for (const child of [
          ...(await m.find(Folder, { where: { projectId }, withDeleted: true })),
          ...(await m.find(File, { where: { projectId }, withDeleted: true })),
        ]) {
          const parent = 'folderId' in child ? child.folderId : child.parentFolderId;
          if (
            parent &&
            parents.has(parent) &&
            (!child.deletedAt || parents.get(parent) !== child.deletionBatchId)
          )
            throw new ApiError(
              409,
              'Resolve independently deleted or active children first.',
              'PERMANENT_DELETE_RESTRICTED',
            );
        }
      }
      for (const row of folders)
        await m.update(Folder, { id: row.id, projectId }, { purging: true });
      for (const row of targets) await m.update(File, { id: row.id, projectId }, { purging: true });
      return targets;
    });
    for (const obj of objects) await store.remove(obj);
    return this.run(async (m) => {
      const { folders, targets } = await this.batches(m, b);
      for (const row of targets) {
        await this.log(m, 'FILE_PERMANENTLY_DELETED', row);
        await m.delete(File, { projectId, id: row.id, purging: true });
      }
      const order = folders
        .map((row) => ({ row, depth: subtree(folders, row.id).depth }))
        .sort((a, b) => a.depth - b.depth);
      for (const { row } of order) {
        await this.log(m, 'FOLDER_PERMANENTLY_DELETED', row);
        await m.delete(Folder, { projectId, id: row.id, purging: true });
      }
      return { fileCount: targets.length, folderCount: folders.length };
    });
  }
}
