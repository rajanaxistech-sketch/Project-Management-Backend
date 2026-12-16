import { APP_ENV } from '../config/env';
import { spawnSync } from 'node:child_process';
if (APP_ENV !== 'local') throw Error('Migration generation is local only');
const name = process.argv[3];
if (!name || !/^[A-Za-z][A-Za-z0-9]*$/.test(name))
  throw Error('Provide a migration name, e.g. AddProjectTable');
const result = spawnSync(
  process.execPath,
  [
    '-r',
    'ts-node/register',
    require.resolve('typeorm/cli.js'),
    'migration:generate',
    'src/database/migrations/mssql/' + name,
    '-d',
    'src/database/data-source.ts',
  ],
  { stdio: 'inherit' },
);
process.exitCode = result.status ?? 1;
