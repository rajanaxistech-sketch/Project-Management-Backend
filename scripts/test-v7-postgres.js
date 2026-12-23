// Disposable loopback PostgreSQL cluster. The configured application database is never opened.
const { randomBytes } = require('node:crypto');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { execFileSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-pg-'));
const data = path.join(dir, 'data'),
  pass = path.join(dir, 'pass');
const bin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const password = randomBytes(32).toString('hex'),
  port = String(50000 + require('node:crypto').randomInt(10000));
const run = (cmd, args) =>
  execFileSync(path.join(bin, cmd), args, {
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, PGPASSWORD: password },
  });
let started = false;
try {
  fs.writeFileSync(pass, password + '\n', { mode: 0o600 });
  run('initdb', [
    '-D',
    data,
    '-U',
    'test',
    '--encoding=UTF8',
    '--locale=C',
    '--auth=scram-sha-256',
    '--pwfile=' + pass,
  ]);
  run('pg_ctl', [
    '-D',
    data,
    '-l',
    path.join(dir, 'postgres.log'),
    '-o',
    '-p ' + port + ' -h 127.0.0.1',
    '-w',
    'start',
  ]);
  started = true;
  run('createdb', ['-h', '127.0.0.1', '-p', port, '-U', 'test', 'pms_v6_test']);
  run('createdb', ['-h', '127.0.0.1', '-p', port, '-U', 'test', 'pms_v9_test']);
  execFileSync(
    process.execPath,
    [
      '--test',
      'tests/action-tracker-db.test.js',
      ...(process.argv.includes('--tracker')
        ? []
        : ['tests/v7.test.js', 'tests/password-migration.test.js']),
    ],
    {
      windowsHide: true,
      stdio: 'inherit',
      env: {
        ...process.env,
        V9_PG_SECRET: password,
        V9_PG_PORT: port,
        V7_PG_PASSWORD: password,
        V7_PG_PORT: port,
        PMS_V6_PG_PORT: port,
        PMS_V6_PG_SECRET: password,
      },
    },
  );
} finally {
  if (started) run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}
