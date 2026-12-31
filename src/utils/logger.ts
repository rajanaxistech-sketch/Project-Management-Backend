import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

const SENSITIVE_KEY =
  /pass(word)?|secret|token|authorization|cookie|otp|smtp_pass|apikey|api_key/i;

const LOG_DIR = join(process.cwd(), 'logs');
let logDirReady = false;

function shouldLogToFile(): boolean {
  if (process.env.LOG_TO_FILE === 'false') return false;
  if (process.env.NODE_ENV === 'test') return false;
  return !process.execArgv.includes('--test');
}

function writeLogFile(filename: string, line: string): void {
  if (!shouldLogToFile()) return;
  try {
    if (!logDirReady) {
      mkdirSync(LOG_DIR, { recursive: true });
      logDirReady = true;
    }
    appendFileSync(join(LOG_DIR, filename), line + '\n', 'utf8');
  } catch {
    // Never crash the app if file logging fails (e.g., read-only filesystem)
  }
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? '[REDACTED]' : redact(v, depth + 1);
  }
  return out;
}

export function serializeError(err: unknown, depth = 0): Record<string, unknown> | undefined {
  if (err === undefined || err === null) return undefined;
  if (depth > 3) return { message: '[Max error cause depth reached]' };
  if (!(err instanceof Error)) {
    return typeof err === 'object'
      ? { detail: redact(err) }
      : { message: String(err) };
  }

  const record = err as Error & Record<string, unknown>;
  const out: Record<string, unknown> = {
    name: err.name,
    message: err.message,
  };

  for (const key of [
    'status',
    'code',
    'errno',
    'syscall',
    'address',
    'port',
    'responseCode',
    'command',
    'response',
  ]) {
    if (record[key] !== undefined) out[key] = record[key];
  }

  if (record.driverError && typeof record.driverError === 'object') {
    const driver = record.driverError as Record<string, unknown>;
    const info =
      driver.originalError && typeof driver.originalError === 'object'
        ? ((driver.originalError as Record<string, unknown>).info as
            | Record<string, unknown>
            | undefined)
        : undefined;
    out.driverError = {
      code: driver.code,
      number: driver.number ?? info?.number,
      constraint: driver.constraint,
      detail: driver.detail,
    };
  }

  if (err.stack) out.stack = err.stack;
  if (record.cause !== undefined) out.cause = serializeError(record.cause, depth + 1);

  return out;
}

function emit(
  level: LogLevel,
  context: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    context,
    message,
  };

  if (meta) {
    const { err, error, ...rest } = meta;
    const rawErr = err ?? error;
    const cleanRest = redact(rest) as Record<string, unknown>;
    for (const [k, v] of Object.entries(cleanRest)) {
      if (v !== undefined) payload[k] = v;
    }
    if (rawErr !== undefined) {
      payload.error = serializeError(rawErr);
    }
  }

  const line = JSON.stringify(payload);
  const isError = level === 'ERROR' || level === 'FATAL';

  if (isError) {
    process.stderr.write(line + '\n');
    writeLogFile('error.log', line);
  } else {
    process.stdout.write(line + '\n');
  }
  writeLogFile('app.log', line);
}

export const logger = {
  info: (context: string, message: string, meta?: Record<string, unknown>) =>
    emit('INFO', context, message, meta),
  warn: (context: string, message: string, meta?: Record<string, unknown>) =>
    emit('WARN', context, message, meta),
  error: (context: string, message: string, meta?: Record<string, unknown>) =>
    emit('ERROR', context, message, meta),
  fatal: (context: string, message: string, meta?: Record<string, unknown>) =>
    emit('FATAL', context, message, meta),
};
