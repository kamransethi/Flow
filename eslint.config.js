const { FlatCompat } = require('@eslint/eslintrc');
const js = require('@eslint/js');
const baseline = require('./harness/checks/baselines/architecture-baseline.json');

const compat = new FlatCompat({
    baseDirectory: __dirname,
    resolvePluginsRelativeTo: __dirname,
    recommendedConfig: js.configs.recommended,
    allConfig: js.configs.all
});

// ── Spec 145 ratchets (ADR 0012) ────────────────────────────────────────────
// New code is held to each rule below. Files with existing debt are listed
// under the "eslint:*" keys of harness/checks/baselines/architecture-baseline.json and
// exempted here; `lint:arch` rule `eslint-baseline` fails when an entry is
// stale or a counted exemption grows, so the lists only shrink.

const SRC_TS = ['src/**/*.ts', 'src/**/*.tsx'];
const TESTS = ['src/__tests__/**', 'src/__mocks__/**', 'src/**/*.test.ts', 'src/**/*.test.tsx'];

/** ProseMirror only through TipTap's re-exports (one copy of each package). */
const PROSEMIRROR_BAN = {
    group: ['prosemirror-*'],
    message: 'Import ProseMirror through @tiptap/pm/* (e.g. @tiptap/pm/tables), never prosemirror-* directly.'
};
/** Subprocesses go through runProcess in src/core/graph/uvRuntime.ts. */
const CHILD_PROCESS_BAN = ['child_process', 'node:child_process'].map((name) => ({
    name,
    message: 'Run subprocesses through runProcess (src/core/graph/uvRuntime.ts; host wrapper src/services/uvRuntime.ts), not child_process.'
}));

const restrictedImports = (withChildProcess) => [
    'error',
    { patterns: [PROSEMIRROR_BAN], paths: withChildProcess ? CHILD_PROCESS_BAN : [] }
];

const MAX_LINES = 800;
const maxLines = (max) => ['error', { max, skipBlankLines: false, skipComments: false }];

module.exports = [
    ...compat.config({
        parser: '@typescript-eslint/parser',
        extends: [
            'eslint:recommended',
            'plugin:@typescript-eslint/recommended',
            'plugin:prettier/recommended'
        ],
        parserOptions: {
            ecmaVersion: 2020,
            sourceType: 'module'
        },
        rules: {
            '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
            '@typescript-eslint/explicit-function-return-type': 'off',
            '@typescript-eslint/no-explicit-any': 'error',
            'no-console': 'off'
        }
    }),
    {
        // Windows worktrees can check out CRLF; Prettier still enforces the
        // committed files as LF through Git's normalization.
        rules: { 'prettier/prettier': ['error', { endOfLine: 'auto' }] }
    },
    {
        files: SRC_TS,
        rules: {
            'no-restricted-imports': restrictedImports(true),
            'max-lines': maxLines(MAX_LINES)
        }
    },
    {
        // Host code logs through src/core/logger.ts (lint:arch host-console).
        files: ['src/webview/**/*.ts', 'src/webview/**/*.tsx'],
        rules: { 'no-console': 'error' }
    },
    {
        // Runtime boundary: only runProcess's home spawns processes.
        files: [
            'src/core/graph/uvRuntime.ts',
            'src/core/graph/toolProbe.ts',
            ...(baseline['eslint:child-process'] ?? [])
        ],
        rules: { 'no-restricted-imports': restrictedImports(false) }
    },
    ...Object.entries(baseline['eslint:max-lines'] ?? {}).map(([file, lines]) => ({
        files: [file],
        rules: { 'max-lines': maxLines(lines) }
    })),
    ...Object.keys(baseline['eslint:no-console'] ?? {}).map((file) => ({
        files: [file],
        rules: { 'no-console': 'off' }
    })),
    ...Object.keys(baseline['eslint:no-explicit-any'] ?? {}).map((file) => ({
        files: [file],
        rules: { '@typescript-eslint/no-explicit-any': 'off' }
    })),
    {
        // Tests: mocks and fixtures legitimately use `any`, spawn processes
        // (git fixtures, ESLint probes) and run long; production rules only.
        files: TESTS,
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            'no-restricted-imports': restrictedImports(false),
            'max-lines': 'off'
        }
    },
    {
        ignores: [
            'dist/**',
            'build/**',
            'coverage/**',
            'node_modules/**',
            '**/*.min.js',
            'eslint.config.js',
            'src/__tests__/playwright/harness/**'
        ]
    },
    {
        files: ['scripts/**/*.js', 'harness/**/*.js'],
        languageOptions: {
            ecmaVersion: 2022,
            sourceType: 'commonjs',
            globals: {
                process: 'readonly',
                console: 'readonly',
                require: 'readonly',
                module: 'writable',
                __dirname: 'readonly'
            }
        },
        rules: {
            'no-console': 'off', // Build scripts can use console.log
            '@typescript-eslint/no-require-imports': 'off', // Node.js build scripts use require
            '@typescript-eslint/no-var-requires': 'off'
        }
    },
    {
        // Screenshot capture scripts run callbacks inside the VS Code window and a Chrome page
        files: ['scripts/docs-screenshots/**/*.js'],
        languageOptions: {
            globals: {
                document: 'readonly',
                window: 'readonly',
                setTimeout: 'readonly'
            }
        }
    }
];
