import { z } from 'zod';
import { uuid, unique, listFields } from './common.validator';
import { limits, categories } from '../constants/document-types';
const description = z.string().trim().max(2000).nullable().optional();
const name = z.string();
export const create = z.strictObject({
  name,
  description,
  parentFolderId: uuid.nullable().default(null),
});
export const edit = z
  .strictObject({ name: name.optional(), description })
  .refine((b) => Object.keys(b).length > 0);
export const move = z.strictObject({ destinationFolderId: uuid.nullable() });
export const upload = z.strictObject({ description, folderId: uuid.nullable().default(null) });
export const replace = z.strictObject({ description });
const ids = z.array(uuid).max(limits.bulkLimit).refine(unique);
export const bulk = z.strictObject({ fileIds: ids.refine((v) => v.length > 0) });
const selection = z.strictObject({ fileIds: ids.default([]), folderIds: ids.default([]) });
const valid = (b: z.infer<typeof selection>) =>
  b.fileIds.length + b.folderIds.length > 0 &&
  b.fileIds.length + b.folderIds.length <= limits.bulkLimit;
export const restore = selection.extend(move.partial().shape).refine(valid);
export const purge = selection.refine(valid);
export const query = z
  .strictObject({
    page: listFields.page,
    limit: listFields.limit.default(20),
    search: listFields.search,
    sortBy: z.enum(['name', 'createdAt', 'updatedAt', 'fileSize', 'deletedAt']).default('name'),
    sortOrder: z.enum(['ASC', 'DESC']).default('ASC'),
    folderId: uuid.optional(),
    parentFolderId: uuid.optional(),
    depth: z.coerce.number().int().positive().max(100).optional(),
    fileType: z.enum(categories).optional(),
    extension: z
      .string()
      .regex(/^[a-z0-9]{1,16}$/i)
      .toLowerCase()
      .optional(),
    uploadedBy: uuid.optional(),
    fromDate: z.iso.date().optional(),
    toDate: z.iso.date().optional(),
    type: z.enum(['ALL', 'FILE', 'FOLDER']).default('ALL'),
    userId: uuid.optional(),
    performedBy: uuid.optional(),
    action: z.string().max(50).optional(),
    fileId: uuid.optional(),
  })
  .refine((q) => !q.fromDate || !q.toDate || q.fromDate <= q.toDate);
export type Query = z.infer<typeof query>;
