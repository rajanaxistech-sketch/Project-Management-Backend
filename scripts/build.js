const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
process.chdir(require('node:path').resolve(__dirname, '..'));
fs.rmSync('dist', { recursive: true, force: true });
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc')], { stdio: 'inherit' });
fs.cpSync('src/templates', 'dist/templates', { recursive: true });
