// ESLint: `npm run lint` (also run by the Test workflow). Recommended JavaScript and TypeScript
// rules; the browser game and the Node scripts each get their own globals.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'node_modules/', 'src/assets/', 'coverage/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The game, the tools and the tests run in the browser (and Vitest).
    files: ['src/**/*.ts', 'games/**/*.ts', 'tools/**/*.ts', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // The map and model scripts run in Node.
    files: ['scripts/**/*.{js,mjs,ts,mts}', '*.config.{js,ts}', 'vite.config.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The offline copy's service worker.
    files: ['public/sw.js'],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
  {
    rules: {
      // Unused names starting with _ are deliberate (placeholders, ignored arguments).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
);
