import { Router } from 'express';
import { auth } from '../middlewares/auth.middleware';
import { permit } from '../middlewares/permission.middleware';
import { documentKey } from '../constants/permissions';
import { guard, handle } from '../controllers/document-library.controller';
const router = Router({ mergeParams: true });
const allow = (...actions: string[]) =>
  permit({ all: ['view', ...actions].map((a) => documentKey + '.' + a) });
const edit = allow('edit'),
  remove = allow('delete'),
  download = allow('download');
router.use(auth, allow(), guard);
router.get('/', handle('combined'));
router.get('/search', handle('search'));
router.get('/summary', handle('summary'));
router.get('/configuration', handle('configuration'));
router.get('/activity', handle('activity'));
router.get('/folders', handle('folders'));
router.post('/folders', allow('create'), handle('create'));
router.get('/folders/tree', handle('tree'));
router.get('/folders/:id', handle('details'));
router.get('/folders/:id/breadcrumbs', handle('breadcrumbs'));
router.patch('/folders/:id', edit, handle('renameFolder'));
router.patch('/folders/:id/move', edit, handle('moveFolder'));
router.delete('/folders/:id', remove, handle('deleteFolder'));
router.get('/files', handle('files'));
router.post('/files/upload', allow('upload'), handle('upload'));
router.get('/files/:id', handle('file'));
router.patch('/files/:id', edit, handle('edit'));
router.patch('/files/:id/move', edit, handle('move'));
router.put('/files/:id/replace', allow('edit', 'upload'), handle('replace'));
router.get('/files/:id/preview', download, handle('preview'));
router.get('/files/:id/download', download, handle('download'));
router.delete('/files/:id', remove, handle('delete'));
router.get('/trash', handle('trash'));
router.patch('/trash/restore', edit, handle('restore'));
router.delete(
  '/trash/permanent',
  permit({ superOnly: true, all: [documentKey + '.view', documentKey + '.delete'] }),
  handle('purge'),
);
router.patch('/bulk/move', edit, handle('bulkMove'));
router.delete('/bulk/delete', remove, handle('bulkDelete'));
router.post('/bulk/download', download, handle('zip'));
export default router;
