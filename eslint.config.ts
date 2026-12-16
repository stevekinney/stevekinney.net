import typescriptEslint from '@typescript-eslint/eslint-plugin';
import globals from 'globals';
import tsParser from '@typescript-eslint/parser';
import parser from 'svelte-eslint-parser';
import svelte from 'eslint-plugin-svelte';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Linter } from 'eslint';
import js from '@eslint/js';
import { FlatCompat } from '@eslint/eslintrc';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const compat = new FlatCompat({
  baseDirectory: __dirname,
  recommendedConfig: js.configs.recommended,
  allConfig: js.configs.all,
});

const config: Linter.Config[] = [
  {
    ignores: [
      '**/.DS_Store',
      '**/node_modules',
      '**/.generated/**',
      'build',
      '.svelte-kit',
      '**/.svelte-kit',
      '**/.wrangler/**',
      'applications/images/worker-configuration.d.ts',
      '**/.turbo',
      '**/build/**',
      '**/.svelte-kit/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/package/**',
      'package',
      'build',
      '**/dist',
      '**/.env',
      '**/.env.*',
      '!**/.env.example',
      '**/pnpm-lock.yaml',
      '**/package-lock.json',
      '**/yarn.lock',
      '**/.obsidian',
      // Claude automation scripts — not project source
      '.claude/**',
      // Gitignored scratch space — not project source
      'tmp/**',
      // Claude Code workflow scripts: top-level `return` and runtime globals, not modules
      '**/*.workflow.js',
    ],
  },
  ...compat.extends('eslint:recommended', 'plugin:@typescript-eslint/recommended', 'prettier'),
  ...svelte.configs['flat/recommended'],
  ...svelte.configs['flat/prettier'],
  {
    plugins: {
      '@typescript-eslint': typescriptEslint,
    },

    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },

      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',

      parserOptions: {
        extraFileExtensions: ['.svelte'],
      },
    },

    rules: {
      'no-unused-vars': 'off',
      'no-import-assign': 'off',

      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['**/*.svelte'],

    languageOptions: {
      parser: parser,
      ecmaVersion: 5,
      sourceType: 'script',

      parserOptions: {
        parser: '@typescript-eslint/parser',
      },
    },

    rules: {
      'no-undef': 'off',
      'svelte/valid-compile': 'off',
      // The site has no base path for `resolve()` to add. Shallow routing also
      // needs a query string or hash, which a bare `resolve()` call can't carry.
      'svelte/no-navigation-without-resolve': [
        'error',
        {
          ignoreLinks: true,
          ignorePushState: true,
          ignoreReplaceState: true,
        },
      ],

      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^\\$\\$\\w+',
          argsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['**/+layout.svelte'],
    rules: {
      'svelte/valid-prop-names-in-kit-pages': 'off',
    },
  },
];

export default config;
