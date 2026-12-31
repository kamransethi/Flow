/** @type {import('jest').Config} */
const os = require('os');
const { jestMaxWorkers } = require('./harness/lib/jestWorkers');

// Git for Windows sets core.autocrlf=true in system config; ignore it for test
// children so temp repositories stay LF unless a test sets it locally.
process.env.GIT_CONFIG_NOSYSTEM = process.env.GIT_CONFIG_NOSYSTEM || '1';

module.exports = {
    preset: 'ts-jest',
    maxWorkers: jestMaxWorkers({
        totalMemory: os.totalmem(),
        parallelism: os.availableParallelism(),
        override: process.env.FLOW_JEST_WORKERS
    }),
    // Recycle a worker whose heap has grown past 1 GB between test files.
    workerIdleMemoryLimit: 1024 ** 3,
    testEnvironment: 'jsdom',
    roots: ['<rootDir>/src', '<rootDir>/harness'],
    testMatch: [
        '**/__tests__/**/*.test.ts',
        '**/__tests__/**/*.test.tsx',
        '**/*.test.ts',
        '**/*.test.tsx'
    ],
    moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
    // tsconfig sets isolatedModules, so ts-jest transpiles without type-checking;
    // `npm run typecheck` (part of lint:all) checks types in one pass.
    // Also run ts-jest over allowed .js files (see transformIgnorePatterns below) so the
    // unified/remark/micromark/mdast/unist/vfile ESM-only packages get transpiled to CommonJS
    // instead of hitting Jest's default "node_modules aren't transformed" behavior.
    transform: {
        'node_modules[\\\\/]@ironcalc[\\\\/]wasm-xlsx[\\\\/].+\\.js$': '<rootDir>/scripts/jestEsbuildTransform.js',
        '^.+\\.tsx?$': ['ts-jest', {}],
        '^.+\\.jsx?$': [
            'ts-jest',
            {
                tsconfig: {
                    allowJs: true,
                    checkJs: false,
                    module: 'commonjs',
                    target: 'es2022',
                    esModuleInterop: true
                }
            }
        ]
    },
    collectCoverageFrom: [
        'src/**/*.ts',
        '!src/**/*.d.ts',
        '!src/**/__tests__/**',
        // Exclude files that depend heavily on VS Code API (tested via integration tests)
        '!src/extension.ts',
        '!src/editor/MarkdownEditorProvider.ts',
        // Export pipeline depends on VS Code UI + external binaries (Chrome/Word); covered via manual/integration testing.
        '!src/features/documentExport.ts',
        // Webview entry-point depends on acquireVsCodeApi() which is VS Code-injected; UI-heavy
        // components are covered by integration/E2E tests rather than jsdom unit tests.
        '!src/webview/editor.ts'
    ],
    coverageThreshold: {
        global: {
            // Ratchet gate — only moves up, never down. Current floor set Jun 2026
            // post-spec-074 (Architecture Consolidation added ~11k lines of VS Code-dependent
            // and UI-heavy code without unit tests). Raise each target by ~2% each sprint as
            // new test suites are added. Aspirational target: 60% across all dimensions.
            branches: 20,
            functions: 20,
            lines: 20,
            statements: 20
        }
    },
    coverageDirectory: 'test-output/coverage',
    coverageReporters: ['text', 'lcov', 'html'],
    // Mock VS Code and other modules for unit tests
    moduleNameMapper: {
        // Path aliases (must mirror tsconfig.json paths and esbuild alias configs)
        '^@shared/(.*)$': '<rootDir>/src/shared/$1',
        '^@core/(.*)$': '<rootDir>/src/core/$1',
        // @ironcalc/workbook is ESM-only. Panel rendering is covered by
        // Playwright with the real bundle; unit tests only need a tiny
        // runtime surface so renderer registry tests can import it.
        '^@ironcalc/workbook$': '<rootDir>/src/__mocks__/ironcalcWorkbook.ts',
        '^@editor/(.*)$': '<rootDir>/src/editor/$1',
        '^@features/(.*)$': '<rootDir>/src/features/$1',
        '^@webview/(.*)$': '<rootDir>/src/webview/$1',
        '^vscode$': '<rootDir>/src/__mocks__/vscode.ts',
        '^mermaid$': '<rootDir>/src/__mocks__/mermaid.ts',
        '^marked$': require('path').join(require('path').dirname(require.resolve('marked')), 'marked.umd.js'),
        // Force cheerio's CommonJS build (jsdom testEnvironment otherwise resolves the
        // "browser" export condition, pointing at an ESM bundle ts-jest can't transform).
        '^cheerio$': '<rootDir>/node_modules/cheerio/dist/commonjs/index.js',
        // Use the slim build for cheerio's own "cheerio" import if referenced internally.
        '^cheerio/slim$': '<rootDir>/node_modules/cheerio/dist/commonjs/slim.js',
        '^emoji-picker-element$': '<rootDir>/src/__mocks__/emoji-picker-element.ts',
        '^uuid$': '<rootDir>/src/__mocks__/uuid.ts',
        '^@tiptap/suggestion$': '<rootDir>/src/__mocks__/@tiptap/suggestion.ts',
        // Optional peers imported by @tiptap/extension-drag-handle but unused
        // by the editor; scripts/build-webview.js and the Playwright harness
        // builder shim them the same way.
        '^@tiptap/extension-collaboration$':
            '<rootDir>/src/__mocks__/@tiptap/extension-collaboration.ts',
        '^@tiptap/y-tiptap$': '<rootDir>/src/__mocks__/@tiptap/y-tiptap.ts',
        '^@tiptap/extension-node-range$':
            '<rootDir>/src/__mocks__/@tiptap/extension-node-range.ts',
        '\\.(css|less|scss)$': '<rootDir>/src/__mocks__/styleMock.ts'
    },
    setupFiles: ['<rootDir>/src/__tests__/setup.ts'],
    setupFilesAfterEnv: ['<rootDir>/src/__tests__/setup-after-env.ts'],
    testPathIgnorePatterns: [
        '/node_modules/',
        '\\.manual\\.test\\.ts$'
    ],
    verbose: true,
    // Fail tests on console warnings/errors to catch issues early
    silent: false,
    // Transform ESM packages and TipTap packages that ship TypeScript source.
    // The unified/remark/micromark/mdast/unist/vfile ecosystem (pulled in by
    // remark-stringify for mdastMarkdownSerializer.ts) ships as pure ESM with
    // no CJS build, so it must be transformed too.
    transformIgnorePatterns: [
        '/node_modules/(?!(d3-.*|internmap|uuid|@tiptap/extension-table-of-contents|bail|ccount|character-entities.*|decode-named-character-reference|devlop|escape-string-regexp|is-plain-obj|longest-streak|mdast-util-.*|micromark.*|remark-.*|trough|unified|unist-util-.*|vfile.*|zwitch|markdown-table|property-information|space-separated-tokens|comma-separated-tokens|trim-lines|hast-util-.*|hastscript|html-void-elements|stringify-entities|web-namespaces|extend|@ironcalc\/wasm-xlsx)/)'
    ]
};
