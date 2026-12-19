// Create a disposable database on the loopback SQL Server only.
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os');
const { execFileSync } = require('node:child_process');
const sql = require('mssql');
const local = require('dotenv').parse(fs.readFileSync('env/.env.local'));
const db = 'pms_' + randomBytes(10).toString('hex') + '_test';
async function main() {
  if (!['localhost', '127.0.0.1'].includes(local.LOCAL_DB_HOST)) throw Error('Loopback required');
  const pool = await sql.connect({
    server: '127.0.0.1',
    port: Number(local.LOCAL_DB_PORT),
    user: local.LOCAL_DB_USERNAME,
    password: local.LOCAL_DB_PASSWORD,
    database: 'master',
    options: { trustServerCertificate: true },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-v7-'));
  let created = false;
  try {
    await pool.request().query('CREATE DATABASE [' + db + ']');
    created = true;
    fs.mkdirSync(path.join(dir, 'env'));
    fs.writeFileSync(path.join(dir, '.env'), 'APP_ENV=local');
    const profile = {
      LOCAL_DB_HOST: '127.0.0.1',
      LOCAL_DB_NAME: db,
      LOCAL_DB_USERNAME: local.LOCAL_DB_USERNAME,
      LOCAL_DB_PASSWORD: local.LOCAL_DB_PASSWORD,
      LOCAL_DB_PORT: local.LOCAL_DB_PORT,
      LOCAL_DB_ENCRYPT: 'false',
      LOCAL_DB_TRUST_SERVER_CERTIFICATE: 'true',
      LOCAL_DB_SYNCHRONIZE: 'false',
      APP_URL: 'http://localhost:5000',
      FRONTEND_URL: 'http://localhost:3000',
      PORT: 5000,
      JWT_SECRET: randomUUID(),
      JWT_EXPIRES_IN: '1h',
      ADMIN_EMAIL: 'admin@example.com',
      ADMIN_PASSWORD: randomUUID(),
      ADMIN_NAME: 'Admin',
      INITIAL_COMPANY_NAME: 'Fixture',
      PASSWORD_ENCRYPTION_ACTIVE_KEY_VERSION: 'v1',
      PASSWORD_ENCRYPTION_KEY_V1: randomBytes(32).toString('base64'),
      PASSWORD_OTP_SECRET: randomUUID(),
    };
    fs.writeFileSync(
      path.join(dir, 'env/.env.local'),
      Object.entries(profile)
        .map(([key, value]) => key + '=' + JSON.stringify(value))
        .join('\n'),
    );
    const run = (args, env = {}) =>
      execFileSync(process.execPath, args, {
        cwd: dir,
        stdio: 'inherit',
        windowsHide: true,
        env: { ...process.env, ...env, TS_NODE_PROJECT: path.resolve('tsconfig.json') },
      });
    const suite = process.argv[2] || 'v7';
    if (!['api', 'v7', 'password-migration', 'sync'].includes(suite)) throw Error('Unknown suite');
    if (suite === 'sync') {
      const file = path.join(dir, 'env/.env.local');
      fs.writeFileSync(
        file,
        fs
          .readFileSync(file, 'utf8')
          .replace('LOCAL_DB_SYNCHRONIZE="false"', 'LOCAL_DB_SYNCHRONIZE="true"'),
      );
      for (const task of ['database', 'seeders/index', 'database', 'seeders/index'])
        run([path.resolve('dist/database/' + task + '.js')]);
      return;
    }
    if (suite === 'api') {
      for (const task of ['database', 'seeders/index'])
        run([path.resolve('dist/database/' + task + '.js')]);
    }
    run(['--test', path.resolve('tests/' + suite + '.test.js')], {
      [suite === 'api'
        ? 'PMS_TEST_DIR'
        : suite === 'password-migration'
          ? 'PMS_V6_TEST_DIR'
          : 'V7_SQL_DIR']: dir,
    });
  } finally {
    if (created) await pool.request().query('DROP DATABASE [' + db + ']');
    await pool.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error('SQL test failed', e.code || e.status);
  process.exitCode = 1;
});
