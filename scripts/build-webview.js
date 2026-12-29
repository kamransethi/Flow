#!/usr/bin/env node

/**
 * Build Script for Webview Bundle
 *
 * Uses esbuild programmatically to build the webview with custom plugins.
 * This allows us to selectively remove console.log/debug/info while keeping
 * console.error and console.warn in production builds.
 *
 * Usage:
 *   node scripts/build-webview.js          # Development build
 *   node scripts/build-webview.js --prod   # Production build (minified, drops console.log)
 *   node scripts/build-webview.js --watch  # Watch mode (development)
 */

const esbuild = require('esbuild');
const fs = require('fs');
const { execSync, spawn } = require('child_process');
const path = require('path');
const { writeIconAssets, ICON_ASSET_DIR } = require('./lib/iconAssets');

const args = process.argv.slice(2);
const isProduction = args.includes('--prod') || process.env.NODE_ENV === 'production';
const isWatch = args.includes('--watch');
const noSourcemap = args.includes('--no-sourcemap');
const isAnalyze = args.includes('--analyze');

// ---------------------------------------------------------------------------
// Installed versions of the libraries the About dialog lists (spec 124 FR-040).
// Injected as __FLOW_DEPS__, the same way as __BUILD_DATE__.
// ---------------------------------------------------------------------------
const ABOUT_DEPENDENCIES = ['@tiptap/core', 'mermaid', 'highlight.js', 'lowlight'];

function readDependencyVersions() {
  const versions = {};
  for (const name of ABOUT_DEPENDENCIES) {
    const pkgPath = path.join(__dirname, '..', 'node_modules', name, 'package.json');
    try {
      versions[name] = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
    } catch {
      versions[name] = 'unknown';
    }
  }
  return versions;
}

// ---------------------------------------------------------------------------
// Tailwind v4 CSS pre-processing
// Each .tw.css is processed by the Tailwind CLI before esbuild bundles it.
// The output replaces the legacy .css file that the .ts entry imports.
// ---------------------------------------------------------------------------
const TW_CLI = path.join(__dirname, '..', 'node_modules', '.bin', 'tailwindcss');

const TAILWIND_ENTRIES = [
  { input: 'src/webview/editor.tw.css',                    output: 'src/webview/editor.generated.css' },
  { input: 'src/webview/graph-panel/graphWebview.tw.css',        output: 'src/webview/graph-panel/graphWebview.generated.css' },
  { input: 'src/webview/settings/settings.tw.css',         output: 'src/webview/settings/settingsPanel.generated.css' },
];

/** One-shot Tailwind build (sync). Runs before esbuild in non-watch mode. */
function runTailwindBuild() {
  console.log('🎨 Processing Tailwind CSS...');
  for (const { input, output } of TAILWIND_ENTRIES) {
    const minifyFlag = isProduction ? ' --minify' : '';
    try {
      execSync(`"${TW_CLI}" -i ${input} -o ${output}${minifyFlag}`, { stdio: 'inherit' });
    } catch (err) {
      console.error(`❌ Tailwind failed for ${input}:`, err.message);
      throw err;
    }
  }
  console.log('✓ Tailwind CSS ready');
}

/** Spawn Tailwind in watch mode alongside esbuild watch. */
function startTailwindWatch() {
  const procs = [];
  for (const { input, output } of TAILWIND_ENTRIES) {
    const proc = spawn(TW_CLI, ['-i', input, '-o', output, '--watch'], {
      stdio: 'inherit',
      shell: false,
    });
    proc.on('error', (err) => {
      console.warn(`⚠️  Tailwind watch error for ${input}:`, err.message);
    });
    procs.push(proc);
  }
  return procs;
}

/**
 * Plugin to provide shims for optional TipTap dependencies
 * These are not used in the editor, but @tiptap/extension-drag-handle
 * tries to import them. We provide empty shims to prevent runtime errors.
 */
const shimOptionalDependenciesPlugin = {
  name: 'shim-optional-deps',
  setup(build) {
    const shims = {
      '@tiptap/extension-collaboration': `
        export const isChangeOrigin = () => false;
      `,
      '@tiptap/y-tiptap': `
        export const absolutePositionToRelativePosition = () => null;
        export const relativePositionToAbsolutePosition = () => null;
        export const ySyncPluginKey = { key: 'ySync', getState: () => null };
      `,
      '@tiptap/extension-node-range': `
        export const getSelectionRanges = () => [];
        export const isNodeRangeSelection = (v) => v instanceof NodeRangeSelection;
        export class NodeRangeSelection {}
      `,
      'tldraw': `
        const lib = globalThis.tldraw || {};
        export const Tldraw = lib.Tldraw;
        export const createTLStore = lib.createTLStore;
        export const getSnapshot = lib.getSnapshot;
        export const loadSnapshot = lib.loadSnapshot;
        export const defaultUserPreferences = lib.defaultUserPreferences;
        export default lib;
      `,
      // Content-only entry for 'mermaid' — its onResolve rule is registered
      // separately below (importer-scoped), not by the generic loop, but it
      // still needs to be in this map so the shared onLoad callback's
      // `shims[args.path]` lookup finds its contents.
      // Live proxy: Mermaid is loaded on demand, so the global may be absent
      // when this module evaluates (spec 235 P0). Property access reads the
      // global at call time instead of capturing undefined at load.
      'mermaid': `
        const mermaidRuntime = new Proxy({}, {
          get(_target, prop) {
            const api = globalThis.mermaid;
            if (!api) return undefined;
            const value = api[prop];
            return typeof value === "function" ? value.bind(api) : value;
          },
        });
        export default mermaidRuntime;
      `,
    };

    for (const [module, content] of Object.entries(shims)) {
      if (module === 'mermaid') continue; // custom onResolve below
      build.onResolve({ filter: new RegExp(`^${module.replace(/\//g, '\\/')}$`) }, () => ({
        path: module,
        namespace: 'optional-dep',
      }));
    }

    build.onLoad({ filter: /.*/, namespace: 'optional-dep' }, (args) => ({
      contents: shims[args.path],
      loader: 'js',
    }));

    // 'mermaid' needs its own rule instead of the generic loop above: our own
    // src/webview/extensions/mermaid.ts deliberately imports the bare package
    // only to redirect it to the single UMD copy already loaded as
    // globalThis.mermaid (dist/mermaid.min.js), avoiding a second full mermaid
    // bundle inside webview.js. But @excalidraw/mermaid-to-excalidraw (used
    // inside the drawing panel to convert Mermaid to an editable Excalidraw
    // drawing) also does `import mermaid from "mermaid"` internally, and it
    // needs a REAL, independent mermaid instance — the drawing-panel webview
    // never loads mermaid.min.js, so redirecting it to globalThis.mermaid
    // there would resolve to undefined and crash on first use (the exact
    // "Cannot read properties of undefined (reading 'initialize')" failure
    // mode). Scope the shim to imports from our own mermaid.ts specifically,
    // by importer path, so every other consumer of "mermaid" (including
    // node_modules packages) gets the real bundled module.
    build.onResolve({ filter: /^mermaid$/ }, (args) => {
      const importerIsOurMermaidExtension = args.importer
        .split(path.sep)
        .join('/')
        .endsWith('src/webview/extensions/mermaid.ts');
      if (!importerIsOurMermaidExtension) {
        return undefined; // let esbuild resolve the real node_modules/mermaid
      }
      return { path: 'mermaid', namespace: 'optional-dep' };
    });
  },
};

/**
 * `@silurus/ooxml`'s render-worker hosts load a worker script with
 * `new URL(..., import.meta.url)`, which an esbuild IIFE bundle cannot resolve.
 * The Office viewer renders on the main thread, so those hosts are never
 * called; replace them to keep their asset URLs and worker-only modules out
 * of the bundle.
 */
/**
 * Excalidraw appends the esm.sh CDN as a font-source fallback. Flow self-hosts
 * every font under dist/excalidraw-assets (EXCALIDRAW_ASSET_PATH) and its CSP
 * blocks external fonts, so the fallback only floods the console with CSP
 * errors; strip it from the bundled package.
 */
const dropExcalidrawCdnFontFallbackPlugin = {
  name: 'drop-excalidraw-cdn-font-fallback',
  setup(build) {
    build.onLoad(
      { filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/].*\.js$/ },
      async (args) => {
        const source = await fs.promises.readFile(args.path, 'utf8');
        if (!source.includes('ASSETS_FALLBACK_URL')) return undefined;
        const patched = source.replace(
          /return (\w+)\.push\(new URL\([^()]*,\s*\w+\.ASSETS_FALLBACK_URL\)\),\s*\1\}/g,
          'return $1}',
        );
        if (patched === source) {
          return {
            errors: [
              {
                text: `Could not strip the Excalidraw CDN font fallback from ${args.path}`,
              },
            ],
          };
        }
        return { contents: patched, loader: 'js' };
      },
    );
  },
};

const stubOoxmlWorkerHostsPlugin = {
  name: 'stub-ooxml-worker-hosts',
  setup(build) {
    build.onResolve(
      { filter: /^\.\/render-worker-host-[^/]+\.js$/ },
      (args) => {
        if (!args.importer.replaceAll('\\', '/').includes('@silurus/ooxml/dist/')) {
          return undefined;
        }
        return { path: args.path, namespace: 'stub-ooxml-worker-host' };
      },
    );
    build.onLoad({ filter: /.*/, namespace: 'stub-ooxml-worker-host' }, () => ({
      contents:
        "export function createRenderWorker() { throw new Error('[ooxml] worker rendering is not used in the Flow Office viewer'); }",
      loader: 'js',
    }));
  },
};

const buildOptions = {
  entryPoints: [
    { in: 'src/webview/editor.ts', out: 'webview' },
    { in: 'src/webview/settings/settingsPanelEntry.tsx', out: 'settings' },
    { in: 'src/webview/graph-panel/graphWebview.ts', out: 'graph' },
    { in: 'src/webview/graph-panel/graph-engine.ts', out: 'graph-engine' },
    { in: 'src/webview/spreadsheet-panel/index.tsx', out: 'spreadsheet-panel' },
    { in: 'src/webview/spreadsheet-panel/sheet.tsx', out: 'sheet-panel' },
    { in: 'src/webview/excalidraw-panel/index.tsx', out: 'drawing-panel' },
    { in: 'src/webview/bpmn-panel/index.tsx', out: 'bpmn-panel' },
    { in: 'src/webview/dmn-panel/index.tsx', out: 'dmn-panel' },
    { in: 'src/webview/form-panel/index.tsx', out: 'form-panel' },
    { in: 'src/webview/features/ofkFileEditor.ts', out: 'ofk-file-editor' },
    { in: 'src/webview/cli-diagram-panel/index.ts', out: 'cli-diagram-panel' },
    { in: 'src/webview/pdf-panel/index.ts', out: 'pdf-panel' },
    { in: 'src/webview/office-panel/index.ts', out: 'office-panel' },
    { in: 'src/webview/diagram-viewer-panel/index.ts', out: 'diagram-viewer' },
    { in: 'src/webview/html-outline-panel/index.tsx', out: 'html-outline-panel' },
    { in: 'src/webview/skills-panel/index.tsx', out: 'skills-panel' },
    { in: 'src/webview/home-panel/index.tsx', out: 'home-panel' },
  ],
  bundle: true,
  outdir: 'dist',
  format: 'iife',
  target: ['es2020'],
  // Emit UTF-8 directly; ASCII escapes bloat the minified release bundle.
  charset: 'utf8',
  tsconfigRaw: {
    compilerOptions: {
      experimentalDecorators: true,
      emitDecoratorMetadata: false,
      useDefineForClassFields: false,
      jsx: 'react-jsx',
    },
  },
  sourcemap: !noSourcemap && !isProduction, // Disable for marketplace builds
  define: {
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __FLOW_DEPS__: JSON.stringify(readDependencyVersions()),
    // @silurus/ooxml builds default parser asset URLs with new URL(..., import.meta.url).
    // An IIFE bundle has no import.meta; the page resolves them against its own
    // document instead. The Office viewer always passes an explicit wasmUrl.
    'import.meta.url': 'document.baseURI',
  },
  minify: isProduction,
  treeShaking: true,
  loader: {
    '.css': 'css',
    '.ttf': 'file',
    '.woff2': 'file',
    '.woff': 'file',
    '.eot': 'file',   // legacy IE format referenced in bpmn-font CSS
    '.svg': 'file',   // SVG font format referenced in bpmn-font CSS
    '.gif': 'file',   // pdf_viewer.css loading spinner
  },
  // TipTap optional dependencies (not used, but drag-handle imports them)
  external: [
    '@tiptap/extension-collaboration',
    '@tiptap/y-tiptap',
    '@tiptap/extension-node-range',
  ],
  // Use esbuild's built-in 'pure' option to remove console.log/debug/info
  // This properly handles parsing and removes the calls during minification
  // while keeping console.error and console.warn
  pure: isProduction ? ['console.log', 'console.debug', 'console.info'] : [],
  plugins: [
    shimOptionalDependenciesPlugin,
    stubOoxmlWorkerHostsPlugin,
    dropExcalidrawCdnFontFallbackPlugin,
  ],
  metafile: isAnalyze,
  alias: {
    '@shared': path.join(__dirname, '../src/shared'),
    '@webview': path.join(__dirname, '../src/webview'),
    '@excalidraw/excalidraw/dist/prod/index.css': path.join(__dirname, '../node_modules/@excalidraw/excalidraw/dist/prod/index.css'),
    '@excalidraw/excalidraw/index.css': path.join(__dirname, '../node_modules/@excalidraw/excalidraw/dist/prod/index.css'),
    'frappe-gantt/dist/frappe-gantt.css': path.join(__dirname, '../node_modules/frappe-gantt/dist/frappe-gantt.css'),
  },
};

async function copyIronCalcWasm() {
  const src = path.join(__dirname, '..', 'node_modules', '@ironcalc', 'wasm', 'wasm_bg.wasm');
  const dest = path.join(__dirname, '..', 'dist', 'ironcalc_bg.wasm');
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  } else {
    console.warn('⚠️  ironcalc wasm_bg.wasm not found — spreadsheet formulas will not work');
  }
}

/**
 * pdf.js loads its worker, CMaps, standard fonts, WASM decoders and ICC
 * profiles at runtime by URL. Copy them next to the bundle so the PDF
 * viewer never needs the network (see pdfPanelHtml.ts for the CSP).
 */
async function copyPdfjsAssets() {
  const srcBase = path.join(__dirname, '..', 'node_modules', 'pdfjs-dist');
  const destBase = path.join(__dirname, '..', 'dist', 'pdfjs');
  if (!fs.existsSync(srcBase)) {
    console.warn('⚠️  pdfjs-dist not found — the PDF viewer will not work');
    return;
  }
  fs.rmSync(destBase, { recursive: true, force: true });
  fs.mkdirSync(destBase, { recursive: true });
  fs.copyFileSync(
    path.join(srcBase, 'build', 'pdf.worker.min.mjs'),
    path.join(destBase, 'pdf.worker.min.mjs'),
  );
  for (const folder of ['cmaps', 'standard_fonts']) {
    fs.cpSync(path.join(srcBase, folder), path.join(destBase, folder), { recursive: true });
  }
  // Only the image decoders: the viewer runs no PDF JavaScript (quickjs) and
  // turns off worker fetching, which disables the ICC decoder (qcms).
  const wasmDest = path.join(destBase, 'wasm');
  fs.mkdirSync(wasmDest, { recursive: true });
  for (const file of fs.readdirSync(path.join(srcBase, 'wasm'))) {
    if (/^(jbig2|openjpeg)\.wasm$|^LICENSE_(PDFJS_)?(JBIG2|OPENJPEG)$/.test(file)) {
      fs.copyFileSync(path.join(srcBase, 'wasm', file), path.join(wasmDest, file));
    }
  }
}

/**
 * `@silurus/ooxml` parsers are Rust WASM assets; the viewer fetches the open
 * format's parser in the page and hands it to the library as a Blob URL (see
 * officeViewerApp.ts). Clean copy the parser WASMs and licenses each build.
 */
async function copyOoxmlAssets() {
  const pkgBase = path.join(__dirname, '..', 'node_modules', '@silurus', 'ooxml');
  const srcBase = path.join(pkgBase, 'dist');
  const destBase = path.join(__dirname, '..', 'dist', 'ooxml');
  if (!fs.existsSync(srcBase)) {
    console.warn('⚠️  @silurus/ooxml not found — the Office viewer will not work');
    return;
  }
  fs.rmSync(destBase, { recursive: true, force: true });
  fs.mkdirSync(destBase, { recursive: true });
  for (const file of ['docx_parser_bg.wasm', 'pptx_parser_bg.wasm']) {
    const src = path.join(srcBase, file);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(destBase, file));
    else console.warn(`⚠️  @silurus/ooxml ${file} not found — Office viewing may fail`);
  }
  for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    const src = path.join(pkgBase, file);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(destBase, file));
  }
}

async function copyExcalidrawAssets() {
  const srcBase = path.join(__dirname, '..', 'node_modules', '@excalidraw', 'excalidraw', 'dist', 'prod');
  const destBase = path.join(__dirname, '..', 'dist', 'excalidraw-assets');
  const folders = ['fonts'];
  for (const folder of folders) {
    const src = path.join(srcBase, folder);
    const dest = path.join(destBase, folder);
    if (fs.existsSync(src)) {
      fs.mkdirSync(dest, { recursive: true });
      // Xiaolai is Excalidraw's CJK fallback only (209 subset files, ~12 MB in the VSIX).
      fs.cpSync(src, dest, {
        recursive: true,
        filter: (file) => path.basename(file) !== 'Xiaolai',
      });
      // Drop copies left by earlier builds.
      fs.rmSync(path.join(dest, 'Xiaolai'), { recursive: true, force: true });
    } else {
      console.warn('⚠️  Drawing ' + folder + ' not found — drawings may not load fonts correctly');
    }
  }
}

async function copyMermaidUmd() {
  const src = require('path').join(__dirname, '..', 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');
  const dest = require('path').join(__dirname, '..', 'dist', 'mermaid.min.js');
  if (fs.existsSync(src)) {
    fs.mkdirSync(require('path').dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  } else {
    console.warn('⚠️  mermaid.min.js not found — Mermaid diagrams will not render');
  }
}

async function copyEmojiData() {
  const src = require('path').join(__dirname, '..', 'media', 'emoji-data.json');
  const dest = require('path').join(__dirname, '..', 'dist', 'emoji-data.json');
  if (fs.existsSync(src)) {
    fs.mkdirSync(require('path').dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  } else {
    console.warn('⚠️  emoji-data.json not found — emoji picker will fall back to CDN');
  }
}

/**
 * Generate dist/icons/ (search index + Phosphor/Font Awesome glyph files +
 * NOTICE.txt) from the pinned icon devDependencies. Spec 121, contract C2.
 */
async function generateIconAssets() {
  const outDir = path.join(__dirname, '..', 'dist', ICON_ASSET_DIR);
  const { files } = writeIconAssets(outDir);
  console.log(`✓ Icon assets ready (dist/${ICON_ASSET_DIR}: ${files.length} files)`);
}

/**
 * After a production build, delete any dist/*.js and dist/*.css files that were
 * not produced by this build run. Catches stale bundles left over from renamed
 * entry points (e.g. excalidraw-panel → drawing-panel).
 */
function cleanStaleBundles(entryPoints) {
  const expected = new Set(entryPoints.flatMap(({ out }) => [`${out}.js`, `${out}.css`]));
  // Files that live in dist/ but are not esbuild outputs from this script
  // (semantic-worker.js comes from build-extension.js, spec 165.)
  const knownNonBundles = new Set(['extension.js', 'semantic-worker.js', 'mermaid.min.js']);

  for (const file of fs.readdirSync('dist')) {
    if ((!file.endsWith('.js') && !file.endsWith('.css')) ||
        knownNonBundles.has(file) ||
        expected.has(file)) {
      continue;
    }
    fs.unlinkSync(`dist/${file}`);
    console.log(`🗑️  Removed stale bundle: dist/${file}`);
  }
}

async function build() {
  if (isWatch) {
    // Watch mode: run Tailwind in watch mode alongside esbuild
    runTailwindBuild(); // Initial sync build so CSS exists before esbuild starts
    startTailwindWatch(); // Then watch for CSS changes

    const context = await esbuild.context({
      ...buildOptions,
      minify: false, // Never minify in watch mode
      plugins: [
        shimOptionalDependenciesPlugin,
        stubOoxmlWorkerHostsPlugin,
        dropExcalidrawCdnFontFallbackPlugin,
      ],
    });

    await copyMermaidUmd();
    await copyIronCalcWasm();
    await copyPdfjsAssets();
    await copyOoxmlAssets();
    await copyExcalidrawAssets();
    await copyEmojiData();
    await generateIconAssets();
    await context.watch();
    console.log('👀 Watching for changes... (Press Ctrl+C to stop)');
  } else {
    // One-time build
    try {
      runTailwindBuild(); // Run Tailwind first
      await copyMermaidUmd();
      await copyIronCalcWasm();
      await copyPdfjsAssets();
      await copyOoxmlAssets();
      await copyExcalidrawAssets();
      await copyEmojiData();
      await generateIconAssets();
      const result = await esbuild.build(buildOptions);
      if (isAnalyze && result.metafile) {
        const text = await esbuild.analyzeMetafile(result.metafile, { verbose: false });
        console.log('\n📦 Bundle size analysis:');
        console.log(text);
        fs.writeFileSync('dist/metafile.json', JSON.stringify(result.metafile));
        console.log('   Full metafile written to dist/metafile.json');
      }
      if (isProduction) {
        cleanStaleBundles(buildOptions.entryPoints);
      }
      if (isProduction || noSourcemap) {
        // Ensure release builds don't leave stale sourcemaps in dist/
        const distFiles = fs.readdirSync('dist');
        for (const file of distFiles) {
          if (file.endsWith('.map')) {
            try {
              fs.unlinkSync(`dist/${file}`);
            } catch {
              // ignore
            }
          }
        }
      }
      console.log(`✅ Webview build complete${isProduction ? ' (production)' : ' (development)'}`);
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
