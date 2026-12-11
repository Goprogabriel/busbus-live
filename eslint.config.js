import js from '@eslint/js';
import ts from 'typescript-eslint';

export default [
  { ignores: ['dist', 'node_modules', 'supabase/.temp'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['tests/**/*.mjs'],
    languageOptions: { globals: {
      URL: 'readonly', fetch: 'readonly', AbortSignal: 'readonly', process: 'readonly', document: 'readonly', window: 'readonly', Buffer: 'readonly', structuredClone: 'readonly',
    } },
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
];
