import { storage as s } from '../config/env';
export const categories = [
  'IMAGE',
  'PDF',
  'DOCUMENT',
  'SPREADSHEET',
  'PRESENTATION',
  'TEXT',
  'VIDEO',
  'AUDIO',
  'ARCHIVE',
  'DESIGN',
  'DATA',
  'OTHER',
] as const;
export type Category = (typeof categories)[number];
export const MB = 1024 ** 2;
export const limits = {
  maxFileSize: s.DOCUMENT_MAX_FILE_SIZE_MB * MB,
  maxVideoSize: s.DOCUMENT_MAX_VIDEO_SIZE_MB * MB,
  maxUploadSize: s.DOCUMENT_MAX_UPLOAD_SIZE_MB * MB,
  maxFiles: s.DOCUMENT_MAX_FILES,
  maxFolderDepth: s.DOCUMENT_MAX_FOLDER_DEPTH,
  bulkLimit: s.DOCUMENT_BULK_LIMIT,
  maxZipSize: s.DOCUMENT_MAX_ZIP_SIZE_MB * MB,
};
type Rule = {
  fileType: Category;
  mimeType: string;
  accepted: string[];
  signature: string;
  canPreview: boolean;
  maxSize: number;
};
export const formats = new Map<string, Rule>();
function add(
  fileType: Category,
  extensions: string,
  mimes: string,
  signature = '',
  canPreview = false,
) {
  for (const ext of extensions.split(' ')) {
    const accepted = mimes.split(' ');
    formats.set(ext, {
      fileType,
      mimeType: accepted[0],
      accepted,
      signature: signature || ext,
      canPreview,
      maxSize: fileType === 'VIDEO' ? limits.maxVideoSize : limits.maxFileSize,
    });
  }
}
add('PDF', 'pdf', 'application/pdf', 'pdf', true);
add('IMAGE', 'jpg jpeg', 'image/jpeg image/jpg', 'jpg', true);
for (const ext of ['png', 'gif', 'webp']) add('IMAGE', ext, 'image/' + ext, ext, true);
add('IMAGE', 'bmp', 'image/bmp image/x-ms-bmp');
add('IMAGE', 'tiff tif', 'image/tiff', 'tif');
add('IMAGE', 'heic', 'image/heic image/heif');
add('IMAGE', 'avif', 'image/avif');
add('IMAGE', 'svg', 'image/svg+xml application/xml text/xml', 'xml');
add('DOCUMENT', 'doc', 'application/msword', 'ole');
add('SPREADSHEET', 'xls', 'application/vnd.ms-excel', 'ole');
add('PRESENTATION', 'ppt', 'application/vnd.ms-powerpoint', 'ole');
add('DOCUMENT', 'rtf', 'application/rtf text/rtf');
add(
  'DOCUMENT',
  'docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document application/zip',
  'container',
  true,
);
add(
  'SPREADSHEET',
  'xlsx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet application/zip',
  'container',
);
add(
  'PRESENTATION',
  'pptx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation application/zip',
  'container',
  true,
);
add('DOCUMENT', 'odt', 'application/vnd.oasis.opendocument.text application/zip', 'container');
add(
  'PRESENTATION',
  'odp',
  'application/vnd.oasis.opendocument.presentation application/zip',
  'container',
);
add(
  'SPREADSHEET',
  'ods',
  'application/vnd.oasis.opendocument.spreadsheet application/zip',
  'container',
);
add('SPREADSHEET', 'csv', 'text/csv text/plain application/vnd.ms-excel', 'text');
add('TEXT', 'txt log', 'text/plain', 'text', true);
add('TEXT', 'md', 'text/markdown text/plain text/x-markdown', 'text');
add('DATA', 'json', 'application/json text/json text/plain', 'json');
add('DATA', 'xml', 'application/xml text/xml', 'xml');
add('VIDEO', 'mp4', 'video/mp4', 'mp4', true);
add('VIDEO', 'mov', 'video/quicktime', 'mov', true);
add('VIDEO', 'webm', 'video/webm', 'webm', true);
add('VIDEO', 'avi', 'video/x-msvideo video/avi');
add('VIDEO', 'mkv', 'video/x-matroska');
add('AUDIO', 'mp3', 'audio/mpeg audio/mp3', 'mp3', true);
add('AUDIO', 'aac', 'audio/aac audio/x-aac', 'aac', true);
add('AUDIO', 'wav', 'audio/wav audio/x-wav audio/wave', 'wav', true);
add('AUDIO', 'ogg', 'audio/ogg application/ogg', 'ogg', true);
add('AUDIO', 'm4a', 'audio/mp4 audio/x-m4a audio/m4a', 'm4a', true);
add('ARCHIVE', 'zip', 'application/zip application/x-zip-compressed', 'container');
add('ARCHIVE', 'rar', 'application/vnd.rar application/x-rar-compressed');
add('ARCHIVE', '7z', 'application/x-7z-compressed');
add('DESIGN', 'psd', 'image/vnd.adobe.photoshop image/x-photoshop application/photoshop');
add('DESIGN', 'ai', 'application/postscript application/pdf application/illustrator');
add('DESIGN', 'eps', 'application/postscript image/x-eps');
add('DESIGN', 'fig', 'application/x-figma application/zip');
export const configuration = {
  ...limits,
  categories,
  allowedExtensions: [...formats.keys()],
  previewExtensions: [...formats].filter(([, r]) => r.canPreview).map(([e]) => e),
};
