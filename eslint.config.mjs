import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['private/', 'node_modules/'] },
  js.configs.recommended,
  {
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    },
  },
  { files: ['app/js/**'], languageOptions: { globals: globals.browser } },
  // core/ and lib/dates.js hold the rules, not the screens. Without browser globals here,
  // reaching for `document` is a lint error, which keeps them testable in plain Node.
  { files: ['app/js/core/**', 'app/js/lib/dates.js'], languageOptions: { globals: globals['shared-node-browser'] } },
  { files: ['app/sw.js'], languageOptions: { globals: globals.serviceworker } },
  { files: ['netlify/**'], languageOptions: { globals: globals.node } },
  { files: ['scripts/**', 'tests/**', '*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser, ExtendableEvent: false } } },
];
