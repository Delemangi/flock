import { base, node, perfectionist, prettier } from 'eslint-config-imperium';

// Modules Herdr provides to mods at runtime.
const HERDR_MODULES = ['^herdr$', '^gpui-kit$', '^gpui-base$'];

// Herdr runs every module of the mod in QuickJS.
const QUICKJS_FILES = ['mods/flock/**/*.js'];
const NOT_IN_QUICKJS = 'Herdr runs this in QuickJS, which does not have it.';
const NODE_ONLY_GLOBALS = [
  'AbortSignal',
  'Buffer',
  'Intl',
  'Temporal',
  '__dirname',
  '__filename',
  'process',
  'require',
  'structuredClone',
];

const config = [
  { ignores: ['mods/flock/gpui-kit.d.ts'] },
  ...base,
  node,
  prettier,
  perfectionist,
  {
    rules: {
      // Field names mirror Herdr's API (space_name, pane_name).
      camelcase: ['error', { properties: 'never' }],
      // Node 24, which runs the tests, has no Map#getOrInsert.
      'e18e/prefer-get-or-insert': ['off'],
      'import-x/no-unresolved': ['error', { ignore: HERDR_MODULES }],
      // Herdr's QuickJS runtime and Node 24 have no Temporal.
      'unicorn/prefer-temporal': ['off'],
    },
  },
  {
    // eslint-plugin-sonarjs 4.2.3 applies this rule to every file, not only tests.
    files: ['**/*.js'],
    ignores: ['**/test/**/*.test.js'],
    rules: { 'sonarjs/no-empty-test-file': ['off'] },
  },
  {
    files: ['mods/flock/main.js'],
    languageOptions: { globals: { localStorage: 'readonly' } },
  },
  {
    files: QUICKJS_FILES,
    rules: {
      'no-restricted-globals': [
        'error',
        ...NODE_ONLY_GLOBALS.map((name) => ({ message: NOT_IN_QUICKJS, name })),
      ],
      'no-restricted-imports': [
        'error',
        { patterns: [{ message: NOT_IN_QUICKJS, regex: '^node:' }] },
      ],
      'no-restricted-syntax': [
        'error',
        {
          message: NOT_IN_QUICKJS,
          selector: 'ImportExpression[source.value=/^node:/]',
        },
      ],
    },
  },
];

export default config;
