#!/usr/bin/env node

/**
 * Build Script for Extension Bundle
 *
 * Uses esbuild programmatically so we can selectively remove console.log/debug/info
 * in production builds while keeping console.warn and console.error.
 *
 * Usage:
 *   node scripts/build-extension.js          # Development build (debug)
 *   node scripts/build-extension.js --prod   # Production build (minified, drops console.log/debug/info, no sourcemaps)
 *   node scripts/build-extension.js --watch  # Watch mode (development)
 *   node scripts/build-extension.js --prod --no-sourcemap # Release build (marketplace)
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const isProduction = args.includes('--prod') || process.env.NODE_ENV === 'production';
const isWatch = args.includes('--watch');
const noSourcemap = args.includes('--no-sourcemap');

// Post-process plugin: replaces any remaining console.log/debug/info references
// (not preceded by a dot) with a no-op. Catches third-party patterns inside
// ternaries that esbuild's `pure` annotation can't eliminate at parse time.
const stripConsolePlugin = {
  name: 'strip-console',
  setup(build) {
    build.onEnd(() => {
      if (!isProduction) return;
      const outfile = build.initialOptions.outfile;
      if (!outfile || !fs.existsSync(outfile)) return;
      const content = fs.readFileSync(outfile, 'utf8');
      const cleaned = content.replace(/(?<!\.)console\.(log|debug|info)\b/g, '(()=>{})');
      if (cleaned !== content) fs.writeFileSync(outfile, cleaned);
    });
  },
};

const buildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'dist/extension.js',
  // Native N-API modules must remain runtime `require()` calls. esbuild cannot
  // bundle their platform-specific `.node` binaries. `sharp` is an optional
  // native require inside @turbodocx/html-to-docx (DOCX image conversion).
  external: ['vscode', 'sharp', '@excalidraw/excalidraw', 'flexsearch'],
  format: 'cjs',
  platform: 'node',
  // Emit UTF-8 directly; ASCII escapes bloat the minified release bundle.
  charset: 'utf8',
  sourcemap: !noSourcemap && !isProduction,
  minify: isProduction,
  treeShaking: true,
  define: {
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  // Remove console.log/debug/info calls in production bundles (keep warn/error).
  // `pure` strips standalone calls in our own code. The onEnd plugin below
  // handles third-party ternary patterns that `pure` can't reach.
  pure: isProduction ? ['console.log', 'console.debug', 'console.info'] : [],
  plugins: [stripConsolePlugin],
  alias: {
    '@shared': path.join(__dirname, '../src/shared'),
    '@core':   path.join(__dirname, '../src/core'),
    '@editor': path.join(__dirname, '../src/editor'),
    '@features': path.join(__dirname, '../src/features'),
    // jsonc-parser's default (UMD) build loads its parts with a runtime
    // `require("./impl/…")` that esbuild can't see, so the bundled copy would
    // fail with "Cannot find module". Its ESM build bundles statically (ADR 0016).
    'jsonc-parser': require.resolve('jsonc-parser/lib/esm/main.js'),
  },
};

// Semantic index worker (spec 165): runs onnxruntime-web off the extension
// host's main thread. Same options as the extension; onnxruntime-web resolves
// to its CJS Node build (the ESM build reads import.meta.url, undefined in CJS).
const workerBuildOptions = {
  ...buildOptions,
  entryPoints: ['src/services/semanticIndexWorker.ts'],
  outfile: 'dist/semantic-worker.js',
  external: [],
  alias: {
    ...buildOptions.alias,
    'onnxruntime-web': path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist', 'ort.node.min.js'),
  },
};

function copyOrtWasm() {
  // onnxruntime-web loads its wasm glue (.mjs) and binary from wasmPaths at
  // runtime; the semantic worker points wasmPaths at dist/vendor/ort/.
  const srcDir = path.join(__dirname, '..', 'node_modules', 'onnxruntime-web', 'dist');
  const destDir = path.join(__dirname, '..', 'dist', 'vendor', 'ort');
  fs.mkdirSync(destDir, { recursive: true });
  for (const name of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) {
    const src = path.join(srcDir, name);
    if (!fs.existsSync(src)) {
      console.warn(`⚠️  ${name} not found — semantic search will not work. Run: npm install`);
      continue;
    }
    fs.copyFileSync(src, path.join(destDir, name));
  }
}

// Dev-only artifacts that vendored packages ship but the extension host never
// loads at runtime — safe to drop before copying into dist/node_modules,
// independent of the .vscodeignore backstop (this also keeps dev builds fast).
const NON_RUNTIME_DIR_NAMES = new Set(['test', 'tests', '__tests__', '.circleci', 'src', '.bin', 'man', '.github']);
const NON_RUNTIME_FILE_PATTERN = /\.map$|^README|^CHANGELOG|^LICENSE|^\.|\.md$|\.d\.[cm]?ts$|^package-lock\.json$|^npm-shrinkwrap\.json$|^tsconfig.*\.json$/i;

function copyDirRecursive(srcDir, destDir, skipDirs) {
  if (!fs.existsSync(srcDir)) {
    return;
  }

  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (NON_RUNTIME_DIR_NAMES.has(entry.name) || skipDirs?.has(entry.name)) continue;
    } else if (NON_RUNTIME_FILE_PATTERN.test(entry.name)) {
      continue;
    }

    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyResvgWasm() {
  // @resvg/resvg-wasm is bundled by esbuild (JS) but its .wasm binary must sit
  // next to dist/extension.js so readFileSync(__dirname, 'resvg.wasm') resolves.
  const src = path.join(__dirname, '..', 'node_modules', '@resvg', 'resvg-wasm', 'index_bg.wasm');
  const dest = path.join(__dirname, '..', 'dist', 'resvg.wasm');
  if (!fs.existsSync(src)) {
    console.warn('⚠️  @resvg/resvg-wasm not found — Excalidraw PNG export will not work. Run: npm install');
    return;
  }
  fs.copyFileSync(src, dest);
}

function copySqlJsWasm() {
  // sql.js (GraphDatabase's in-process engine — docs/adr/0003) is bundled by
  // esbuild (JS) but its .wasm binary must sit next to dist/extension.js so
  // sqlEngine.ts's locateFile(__dirname, 'sql-wasm.wasm') resolves. Same
  // pattern as copyResvgWasm() above.
  const src = path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  const dest = path.join(__dirname, '..', 'dist', 'sql-wasm.wasm');
  if (!fs.existsSync(src)) {
    console.warn('⚠️  sql.js not found — the knowledge graph indexer will not work. Run: npm install');
    return;
  }
  fs.copyFileSync(src, dest);
}

function copyExcalidrawAddon() {
  // @excalidraw/excalidraw is a large library used for server-side SVG export
  // during document export. It's only loaded on-demand when renderExcalidraw()
  // is called, so we mark it external and copy to dist/node_modules/.
  const excalidrawDir = path.join(__dirname, '..', 'node_modules', '@excalidraw');
  const distDir = path.join(__dirname, '..', 'dist');
  if (!fs.existsSync(excalidrawDir)) {
    console.warn('⚠️  @excalidraw/excalidraw not found — Excalidraw export will not work. Run: npm install');
    return;
  }

  // Wipe any stale @excalidraw from prior builds
  const excalidrawDest = path.join(distDir, 'node_modules', '@excalidraw');
  if (fs.existsSync(excalidrawDest)) {
    fs.rmSync(excalidrawDest, { recursive: true, force: true });
  }

  // Copy all @excalidraw sub-packages, but skip dist/dev and dist/types inside
  // the main excalidraw package — only dist/prod is needed at runtime (main
  // field points to dist/prod/index.js). This saves ~35 MB per build.
  const SKIP_IN_EXCALIDRAW = new Set(['dev', 'types']);
  // Host-side exportToSvg needs neither: the webview loads fonts from
  // dist/excalidraw-assets, and the default (en) locale is bundled in the chunks.
  const SKIP_IN_EXCALIDRAW_PROD = new Set(['fonts', 'locales']);
  // Private deps of the skipped mermaid-to-excalidraw (and katex): ~43 MB, never loaded host-side.
  const SKIP_IN_EXCALIDRAW_NODE_MODULES = new Set(['mermaid', '@mermaid-js', '@braintree', '@chevrotain', 'chevrotain', 'katex']);
  for (const pkg of fs.readdirSync(excalidrawDir)) {
    if (pkg === 'mermaid-to-excalidraw') continue;
    const srcPkg = path.join(excalidrawDir, pkg);
    const destPkg = path.join(excalidrawDest, pkg);
    if (pkg === 'excalidraw') {
      // Selective copy: include everything except dist/dev and dist/types
      for (const entry of fs.readdirSync(srcPkg)) {
        const src = path.join(srcPkg, entry);
        const dest = path.join(destPkg, entry);
        if (entry === 'dist') {
          for (const variant of fs.readdirSync(src)) {
            if (SKIP_IN_EXCALIDRAW.has(variant)) continue;
            copyDirRecursive(path.join(src, variant), path.join(dest, variant), variant === 'prod' ? SKIP_IN_EXCALIDRAW_PROD : undefined);
          }
        } else {
          const stat = fs.statSync(src);
          if (stat.isDirectory()) {
            copyDirRecursive(src, dest, entry === 'node_modules' ? SKIP_IN_EXCALIDRAW_NODE_MODULES : undefined);
          } else {
            if (!NON_RUNTIME_FILE_PATTERN.test(entry)) {
              fs.mkdirSync(destPkg, { recursive: true });
              fs.copyFileSync(src, dest);
            }
          }
        }
      }
    } else {
      copyDirRecursive(srcPkg, destPkg);
    }
  }
}

function copyFlexsearchRuntime() {
  // searchIndex.ts requires flexsearch lazily; keep it external so the
  // default CJS bundle is loaded at runtime instead of eagerly adding ~53 KB.
  const pkgDir = path.join(__dirname, '..', 'node_modules', 'flexsearch');
  const destDir = path.join(__dirname, '..', 'dist', 'node_modules', 'flexsearch');
  const files = ['package.json', 'dist/flexsearch.bundle.min.js'];
  if (!fs.existsSync(pkgDir)) {
    console.warn('⚠️  flexsearch not found — full-text search will not work. Run: npm install');
    return;
  }
  for (const file of files) {
    const src = path.join(pkgDir, file);
    const dest = path.join(destDir, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function copyIronCalcXlsxWasm() {
  // @ironcalc/wasm-xlsx (the extension host's .xlsx reader/writer) is bundled
  // by esbuild (JS), but its .wasm must sit next to dist/extension.js so
  // xlsxHost.ts can read it. One platform-independent file replaces the
  // per-OS native addon. Named apart from dist/ironcalc_bg.wasm, which is the
  // webview's engine-only build.
  const src = path.join(__dirname, '..', 'node_modules', '@ironcalc', 'wasm-xlsx', 'wasm_bg.wasm');
  const dest = path.join(__dirname, '..', 'dist', 'ironcalc_xlsx_bg.wasm');
  if (!fs.existsSync(src)) {
    console.warn('⚠️  @ironcalc/wasm-xlsx not found — XLSX spreadsheet editing will not work. Run: npm install');
    return;
  }
  fs.copyFileSync(src, dest);
  // Drop the native addon copied by earlier builds so it cannot ship again.
  fs.rmSync(path.join(__dirname, '..', 'dist', 'node_modules', '@ironcalc'), { recursive: true, force: true });
}

function copyInterFonts() {
  // OpenFlowKit PNG export (spec 168, R5): resvg needs TTF files to draw text.
  const srcDir = path.join(__dirname, '..', 'assets', 'fonts');
  const destDir = path.join(__dirname, '..', 'dist', 'fonts');
  fs.mkdirSync(destDir, { recursive: true });
  for (const name of ['Inter-Regular.ttf', 'Inter-SemiBold.ttf', 'OFL.txt']) {
    fs.copyFileSync(path.join(srcDir, name), path.join(destDir, name));
  }
}

function copyDictionaryFiles() {
  // dictionary-en-us uses readFile(__dirname, 'index.aff') at runtime.
  // After bundling, __dirname resolves to dist/, so the .aff/.dic files
  // must live there alongside extension.js.
  const dictSrc = path.join(__dirname, '..', 'node_modules', 'dictionary-en-us');
  const distDir = path.join(__dirname, '..', 'dist');
  for (const name of ['index.aff', 'index.dic']) {
    const src = path.join(dictSrc, name);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(distDir, name));
    } else {
      console.warn(`⚠️  ${name} not found — Spell Check will not work. Run: npm install`);
    }
  }
}

async function build() {
  if (isWatch) {
    // Watch mode - development build
    const context = await esbuild.context({
      ...buildOptions,
      minify: false, // Never minify in watch mode
      pure: [], // Keep all console logs in watch mode
    });
    const workerContext = await esbuild.context({
      ...workerBuildOptions,
      minify: false,
      pure: [],
    });

    copyResvgWasm();
    copyInterFonts();
    copySqlJsWasm();
    copyExcalidrawAddon();
    copyFlexsearchRuntime();
    copyIronCalcXlsxWasm();
    copyDictionaryFiles();
    copyOrtWasm();
    await workerContext.watch();
    await context.watch();
    console.log('👀 Watching for changes... (Press Ctrl+C to stop)');
  } else {
    // One-time build
    try {
      await esbuild.build(buildOptions);
      await esbuild.build(workerBuildOptions);
      copyOrtWasm();
      copyResvgWasm();
      copyInterFonts();
      copySqlJsWasm();
      copyExcalidrawAddon();
      copyFlexsearchRuntime();
      copyIronCalcXlsxWasm();
      copyDictionaryFiles();

      // Ensure release builds don't leave stale sourcemaps in dist/
      if (isProduction || noSourcemap) {
        try {
          fs.unlinkSync('dist/extension.js.map');
        } catch {
          // ignore - file may not exist
        }
        try {
          fs.unlinkSync('dist/semantic-worker.js.map');
        } catch {
          // ignore - file may not exist
        }
      }

      console.log(
        `✅ Extension build complete${isProduction ? ' (production)' : ' (development)'}${noSourcemap ? ' (no sourcemap)' : ''
        }`
      );
    } catch (error) {
      console.error('❌ Build failed:', error);
      process.exit(1);
    }
  }
}

build().catch((error) => {
  console.error('❌ Build failed:', error);
  process.exit(1);
});
