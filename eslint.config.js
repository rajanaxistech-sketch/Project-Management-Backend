const ts = require('typescript-eslint');
module.exports = [
  { ignores: ['dist/**'] },
  ...ts.configs.recommended,
  { files: ['**/*.js'], rules: { '@typescript-eslint/no-require-imports': 'off' } },
  require('eslint-config-prettier'),
];
