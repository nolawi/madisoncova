// ESLint flat config: JavaScript, TypeScript (type-aware for src/) and Astro components.
// `npm run lint` runs in CI (web-checks). Type errors themselves are caught by `npm run check` (astro check + tsc).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', '.venv/', '.astro/', '.cache/', 'public/', 'pipeline/', 'data/', '.*.mjs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...astro.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // Published JSON is loosely typed on purpose; tighten module by module.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      eqeqeq: ['error', 'smart'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      'prefer-const': 'error',
    },
  },
  {
    // Type-aware rules for the site's TypeScript: catch unhandled promises and similar bugs.
    files: ['src/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
    },
  },
  {
    // Node scripts and test runners print progress.
    files: ['scripts/**', 'tests/**/*.mjs'],
    rules: { 'no-console': 'off' },
  },
);
