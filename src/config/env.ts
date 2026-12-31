import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { z } from 'zod';
function read(file: string) {
  try {
    return parse(readFileSync(file));
  } catch {
    throw Error('Cannot read ' + file);
  }
}
function validate<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error(
      'Invalid or missing settings: ' + result.error.issues.map((i) => i.path.join('.')).join(', '),
    );
  return result.data;
}
export const { APP_ENV } = validate(
  z.object({ APP_ENV: z.enum(['local', 'stage']) }),
  read('.env'),
);
const file = read('env/.env.' + APP_ENV);
const port = z.coerce.number().int().min(1).max(65535);
const required = z.string().trim().min(1);
const flag = z.enum(['true', 'false']).transform((v) => v === 'true');
export const local =
  APP_ENV === 'local'
    ? validate(
      z.object({
        LOCAL_DB_HOST: required,
        LOCAL_DB_PORT: port,
        LOCAL_DB_INSTANCE: z.literal('').optional(),
        LOCAL_DB_USERNAME: required,
        LOCAL_DB_PASSWORD: z.string().min(1),
        LOCAL_DB_NAME: required,
        LOCAL_DB_ENCRYPT: flag,
        LOCAL_DB_TRUST_SERVER_CERTIFICATE: flag,
        LOCAL_DB_SYNCHRONIZE: flag,
      }),
      file,
    )
    : null;
const stageMssql =
  !local && ('DB_SERVER' in file || 'DB_USER' in file || 'DB_ENCRYPT' in file)
    ? validate(
      z.object({
        DB_SERVER: required,
        DB_PORT: port,
        DB_USER: required,
        DB_PASSWORD: z.string().min(1),
        DB_NAME: required,
        DB_ENCRYPT: flag,
        DB_TRUST_SERVER_CERTIFICATE: flag,
      }),
      file,
    )
    : null;
export const mssql = local
  ? {
    encrypt: local.LOCAL_DB_ENCRYPT,
    trustServerCertificate: local.LOCAL_DB_TRUST_SERVER_CERTIFICATE,
  }
  : stageMssql
    ? {
      encrypt: stageMssql.DB_ENCRYPT,
      trustServerCertificate: stageMssql.DB_TRUST_SERVER_CERTIFICATE,
    }
    : null;
export const db = local
  ? {
    DB_HOST: local.LOCAL_DB_HOST,
    DB_PORT: local.LOCAL_DB_PORT,
    DB_USERNAME: local.LOCAL_DB_USERNAME,
    DB_PASSWORD: local.LOCAL_DB_PASSWORD,
    DB_NAME: local.LOCAL_DB_NAME,
    DB_SSL: false,
  }
  : stageMssql
    ? {
      DB_HOST: stageMssql.DB_SERVER,
      DB_PORT: stageMssql.DB_PORT,
      DB_USERNAME: stageMssql.DB_USER,
      DB_PASSWORD: stageMssql.DB_PASSWORD,
      DB_NAME: stageMssql.DB_NAME,
      DB_SSL: false,
    }
    : validate(
      z.object({
        DB_HOST: required,
        DB_PORT: port,
        DB_USERNAME: required,
        DB_PASSWORD: z.string().min(1),
        DB_NAME: required,
        DB_SSL: z.enum(['true', 'false']).transform((v) => v === 'true'),
      }),
      file,
    );

export function encryptionSetting(name: string) {
  const value = process.env[name] ?? file[name];
  if (
    name.startsWith('PASSWORD_ENCRYPTION_KEY_') &&
    [file.JWT_SECRET, db.DB_PASSWORD, file.ADMIN_PASSWORD, file.SMTP_PASSWORD].includes(value)
  )
    return undefined;
  return value;
}
export function appConfig() {
  return validate(
    z.object({
      PORT: port,
      APP_URL: z.url({ protocol: /^https?$/ }),
      FRONTEND_URL: z.url({ protocol: /^https?$/ }),
      JWT_SECRET: required.min(32),
      JWT_EXPIRES_IN: z.string().regex(/^[1-9]\d*[smhd]$/),
    }),
    file,
  );
}
export function mailConfig() {
  const merged = { ...file, ...process.env };
  if (
    !merged.SMTP_HOST &&
    !merged.SMTP_USER &&
    !merged.SMTP_PASSWORD &&
    !merged.MAIL_FROM_ADDRESS &&
    !merged.EMAIL_FROM
  )
    return null;
  return validate(
    z.object({
      SMTP_HOST: required,
      SMTP_PORT: port,
      SMTP_USER: required,
      SMTP_PASSWORD: z.string().min(1),
      EMAIL_FROM: z.email(),
      SMTP_SECURE: flag.optional(),
      SMTP_DEBUG: flag.optional(),
      SMTP_IP_FAMILY: z.enum(['4', '6']).optional(),
    }),
    { ...merged, EMAIL_FROM: merged.MAIL_FROM_ADDRESS || merged.EMAIL_FROM },
  );
}
export function adminConfig() {
  return validate(
    z.object({
      ADMIN_EMAIL: z.email().max(254).toLowerCase(),
      ADMIN_NAME: required.max(100),
      ADMIN_PASSWORD: z
        .string()
        .min(12)
        .refine((s) => Buffer.byteLength(s) <= 72),
    }),
    file,
  );
}

const positive = (n: number, max = 4096) => z.coerce.number().int().positive().max(max).default(n);
export const storage = validate(
  z.object({
    DOCUMENT_SCANNER_PATH: z.string().trim().optional(),
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    LOCAL_STORAGE_PATH: required.default('./storage'),
    DOCUMENT_MAX_FILE_SIZE_MB: positive(50),
    DOCUMENT_MAX_VIDEO_SIZE_MB: positive(200),
    DOCUMENT_MAX_UPLOAD_SIZE_MB: positive(250),
    DOCUMENT_MAX_FILES: positive(10, 500),
    DOCUMENT_MAX_FOLDER_DEPTH: positive(5, 100),
    DOCUMENT_BULK_LIMIT: positive(100, 500),
    DOCUMENT_MAX_ZIP_SIZE_MB: positive(500, 16384),
    AWS_REGION: z.string().optional(),
    AWS_S3_BUCKET: z.string().optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    AWS_SESSION_TOKEN: z.string().optional(),
  }),
  { ...file, ...process.env },
);

export const settings = { ...file, ...process.env };
export function initialCompany() {
  const name = settings.INITIAL_COMPANY_NAME?.trim().replace(/\s+/g, ' ');
  if (!name || name.length < 2 || name.length > 200)
    throw Error(
      'Set INITIAL_COMPANY_NAME to the verified company name before migration or seeding',
    );
  return name;
}

export const otpConfig = validate(
  z.object({
    PASSWORD_OTP_LENGTH: z.coerce.number().int().min(6).max(10).default(6),
    PASSWORD_OTP_EXPIRY_SECONDS: positive(300, 900),
    PASSWORD_OTP_RESEND_SECONDS: positive(60, 900),
    PASSWORD_OTP_MAX_ATTEMPTS: positive(5, 10),
    PASSWORD_OTP_WINDOW_LIMIT: positive(10, 100),
    PASSWORD_OTP_IP_LIMIT: positive(50, 1000),
  }),
  settings,
);
export function otpSecret() {
  const key = settings.PASSWORD_OTP_SECRET;
  if (
    !key ||
    key.trim().length < 32 ||
    [
      file.JWT_SECRET,
      db.DB_PASSWORD,
      file.SMTP_PASSWORD,
      file.ADMIN_PASSWORD,
      ...Object.entries(settings)
        .filter(([k]) => k.startsWith('PASSWORD_ENCRYPTION_KEY_'))
        .map(([, v]) => v),
    ].includes(key)
  )
    return;
  return key;
}
