const source = require('node:fs').existsSync('src/database/data-source.ts');
if (source) require('ts-node/register');
const task = process.argv[2];
if (!['database', 'seeders', 'generate-migration'].includes(task)) throw Error('Unknown task');
if (!source && task === 'generate-migration') throw Error('Use a local source checkout');
require('../' + (source ? 'src' : 'dist') + '/database/' + task);
