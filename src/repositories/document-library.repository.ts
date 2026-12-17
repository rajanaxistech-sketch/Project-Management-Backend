import { SelectQueryBuilder, ObjectLiteral, In } from 'typeorm';
import { source } from '../database/data-source';
import {
  DocumentFile as File,
  DocumentFolder as Folder,
  DocumentActivity as Activity,
} from '../entities/document.entity';
import { User } from '../entities/user.entity';
import { Query } from '../validators/document-library.validator';
import {
  Library,
  ancestry,
  brief,
  folder,
  info,
  subtree,
} from '../services/document-library.service';
import { paginate, term } from '../utils/pagination';
const manager = () => source.manager;
function dates<T extends ObjectLiteral>(builder: SelectQueryBuilder<T>, q: Query) {
  if (q.fromDate) builder.andWhere('d.createdAt >= :start', { start: new Date(q.fromDate) });
  if (q.toDate)
    builder.andWhere('d.createdAt < :end', { end: new Date(Date.parse(q.toDate) + 86400000) });
}
export async function history(projectId: string, q: Query) {
  const db = manager().createQueryBuilder(Activity, 'd').where({ projectId });
  dates(db, q);
  if (q.userId || q.performedBy) db.andWhere({ performedBy: q.userId ?? q.performedBy });
  if (q.fileId) db.andWhere({ fileId: q.fileId });
  if (q.folderId) db.andWhere({ folderId: q.folderId });
  if (q.action) db.andWhere({ action: q.action });
  const [data, total] = await db
    .orderBy('d.createdAt', 'DESC')
    .addOrderBy('d.id')
    .skip((q.page - 1) * q.limit)
    .take(q.limit)
    .getManyAndCount();
  const userIds = [...new Set(data.map((r) => r.performedBy).filter(Boolean))];
  const users = userIds.length
    ? await manager().find(User, {
        where: { id: In(userIds) },
        select: { id: true, email: true, name: true },
        withDeleted: true,
      })
    : [];
  const userMap = new Map(users.map((u) => [u.id.toLowerCase(), u]));
  const enriched = data.map((row) => {
    const actor = row.performedBy ? userMap.get(row.performedBy.toLowerCase()) : undefined;
    return {
      ...row,
      performedByEmail: actor?.email ?? null,
      performedByName: actor?.name ?? null,
    };
  });
  return { data: enriched, pagination: paginate(q.page, q.limit, total) };
}
export async function listing(
  lib: Library,
  q: Query,
  mode: 'files' | 'folders' | 'combined' | 'search' | 'trash',
) {
  const projectId = lib.projectId,
    trash = mode === 'trash',
    combined = mode === 'combined';
  const parentId = mode === 'folders' ? q.parentFolderId : q.folderId;
  const currentFolder =
    parentId && !trash ? brief(await folder(manager(), projectId, parentId)) : null;
  const dirs = manager().createQueryBuilder(Folder, 'd').where({ projectId });
  const docs = manager().createQueryBuilder(File, 'd').where({ projectId });
  function filters<T extends File | Folder>(db: SelectQueryBuilder<T>, file: boolean) {
    if (trash)
      db.withDeleted()
        .andWhere('d.deletedAt IS NOT NULL')
        .andWhere('d.deletionRoot = :root', { root: true });
    const parent = file ? 'd.folderId' : 'd.parentFolderId';
    if (parentId) db.andWhere(parent + ' = :parentId', { parentId });
    else if (combined || mode === 'folders') db.andWhere(parent + ' IS NULL');
    if (q.search) {
      const fields = ['d.name', 'd.description', ...(file ? ['d.originalName'] : [])];
      db.andWhere(
        '(' + fields.map((f) => 'LOWER(' + f + ") LIKE :term ESCAPE '!'").join(' OR ') + ')',
        { term: term(q.search) },
      );
    }
    dates(db, q);
    db.leftJoinAndSelect(file ? 'd.folder' : 'd.parent', 'parent');
    const sort = !file && q.sortBy === 'fileSize' ? 'name' : q.sortBy;
    db.orderBy('d.' + sort, q.sortOrder).addOrderBy('d.id', 'ASC');
  }
  filters(dirs, false);
  filters(docs, true);
  if (q.extension) docs.andWhere({ extension: q.extension });
  if (q.fileType) docs.andWhere({ fileType: q.fileType });
  if (q.uploadedBy) docs.andWhere({ uploadedBy: q.uploadedBy });
  const skip = (q.page - 1) * q.limit;
  const folderCount =
    mode === 'files' || q.type === 'FILE' || q.extension || q.fileType || q.uploadedBy
      ? 0
      : await dirs.getCount();
  const fileCount = mode === 'folders' || q.type === 'FOLDER' ? 0 : await docs.getCount();
  const folders = skip < folderCount ? await dirs.skip(skip).take(q.limit).getMany() : [];
  const remaining = q.limit - folders.length;
  const files =
    remaining && fileCount
      ? await docs
          .skip(Math.max(0, skip - folderCount))
          .take(remaining)
          .getMany()
      : [];
  const map = (r: File | Folder) => info(r, lib.download, lib.access.isSuperAdmin);
  const data =
    mode === 'files'
      ? files.map(map)
      : mode === 'folders'
        ? folders.map(map)
        : { currentFolder, folders: folders.map(map), files: files.map(map) };
  return { data, pagination: paginate(q.page, q.limit, folderCount + fileCount) };
}
export async function summary(projectId: string) {
  const totalFolders = await manager().countBy(Folder, { projectId });
  const rows = await manager()
    .createQueryBuilder(File, 'd')
    .withDeleted()
    .where({ projectId })
    .select('d.fileType', 'category')
    .addSelect('COUNT(*)', 'amount')
    .addSelect('SUM(d.fileSize)', 'bytes')
    .addSelect('COUNT(d.deletedAt)', 'deleted')
    .addSelect('SUM(CASE WHEN d.deletedAt IS NULL THEN 0 ELSE d.fileSize END)', 'trash')
    .groupBy('d.fileType')
    .getRawMany();
  let totalFiles = 0,
    trashFiles = 0,
    totalStorageBytes = 0,
    trashStorageBytes = 0;
  const fileTypes: Record<string, number> = {};
  for (const row of rows) {
    fileTypes[row.category] = Number(row.amount) - Number(row.deleted);
    totalFiles += fileTypes[row.category];
    trashFiles += Number(row.deleted);
    totalStorageBytes += Number(row.bytes);
    trashStorageBytes += Number(row.trash);
  }
  return {
    totalFiles,
    totalFolders,
    trashFiles,
    activeStorageBytes: totalStorageBytes - trashStorageBytes,
    trashStorageBytes,
    totalStorageBytes,
    fileTypes,
  };
}
export async function folders(
  projectId: string,
  id: string | undefined,
  q: Query,
  mode: 'details' | 'breadcrumbs' | 'tree',
) {
  const all = await manager().find(Folder, {
    where: { projectId },
    order: { name: 'ASC', id: 'ASC' },
  });
  if (mode === 'tree') {
    if (q.parentFolderId) await folder(manager(), projectId, q.parentFolderId);
    type Node = { id: string; name: string; children: Node[] };
    const tree = (parent: string | null, depth: number): Node[] =>
      depth === 0
        ? []
        : all
            .filter((f) => f.parentFolderId === parent)
            .map(({ id, name }) => ({ id, name, children: tree(id, depth - 1) }));
    return tree(q.parentFolderId ?? null, q.depth ?? 100);
  }
  const row = await folder(manager(), projectId, id!);
  const chain = ancestry(all, row.id);
  if (mode === 'breadcrumbs') return [{ id: null, name: 'Document Library' }, ...chain.map(brief)];
  row.parent = chain.at(-2);
  const ids = new Set(subtree(all, row.id).ids);
  const entries = await manager().find(File, {
    where: { projectId },
    select: { fileSize: true, folderId: true },
  });
  return {
    ...info(row),
    fileCount: entries.filter((f) => f.folderId === id).length,
    subfolderCount: all.filter((f) => f.parentFolderId === id).length,
    totalStorageBytes: entries.reduce(
      (sum, f) => sum + (f.folderId && ids.has(f.folderId) ? f.fileSize : 0),
      0,
    ),
  };
}
