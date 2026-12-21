import { RequestHandler } from 'express';
import multer from 'multer';
import { ApiError } from '../utils/api-error';
export function spreadsheet(
  ext: RegExp,
  mimes: Set<string>,
  message: string,
  fields = 4,
): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 + 1, files: 1, fields, fieldSize: 256, parts: fields + 2 },
    fileFilter: (_req, file, cb) => {
      const mime = String(file.mimetype || '').toLowerCase();
      if (!ext.test(file.originalname) || !mimes.has(mime))
        return cb(new ApiError(415, message, 'INVALID_EXCEL_FILE'));
      cb(null, true);
    },
  }).single('file');
  return (req, res, next) =>
    upload(req, res, (err) => {
      if (err instanceof ApiError) return next(err);
      if (err?.code === 'LIMIT_FILE_SIZE' || (req.file?.size ?? 0) > 5242880)
        return next(new ApiError(413, 'Maximum file size is 5 MB.', 'EXCEL_FILE_TOO_LARGE'));
      if (err) return next(new ApiError(400, 'Invalid multipart upload.', 'INVALID_EXCEL_FILE'));
      // Keep ZIP-based workbooks out of the legacy XLS and plain CSV readers.
      if (
        req.file &&
        /\.(xls|csv)$/i.test(req.file.originalname) &&
        req.file.buffer.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4]))
      )
        return next(
          new ApiError(
            415,
            'The workbook format does not match its extension.',
            'INVALID_EXCEL_FILE',
          ),
        );
      next();
    });
}
