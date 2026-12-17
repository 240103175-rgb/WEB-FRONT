// Anti-slop gate: strict TS rules + cyclomatic complexity ceiling (AGENTS.md, req. 2.7).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/node_modules/**',
      '**/coverage/**',
      'packages/api-client/src/schema.ts',
      'apps/web/next-env.d.ts',
      '**/.next-e2e/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'load-testing/**',
      'infra/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.mjs', '**/*.config.{js,ts,mjs}'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      complexity: ['error', 15],
      'max-depth': ['error', 4],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    // Agent skill / orchestrator CLIs print their report to stdout by design.
    files: [
      '.agents/**/scripts/**/*.mjs',
      'scripts/**/*.mjs',
      'orchestrator/**/*.mjs',
      'orchestrator/src/cli.ts',
      'orchestrator/src/oncall/cli.ts',
    ],
    rules: { 'no-console': 'off' },
  },
);
