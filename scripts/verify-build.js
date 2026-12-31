#!/usr/bin/env node

/**
 * Build Verification Script
 *
 * Verifies that critical CSS classes and JavaScript functions
 * are present in the bundled output files.
 *
 * Usage: node scripts/verify-build.js
 */

const fs = require('fs');
const path = require('path');
const guards = require('./lib/ofkCanvasGuards');

const REQUIRE_OFK_CANVAS = guards.isRequireMode(process.env, process.argv.slice(2));
const OFK_LOCK = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'ofk-canvas', 'ofk-canvas.lock.json'), 'utf8'),
);

function assertNoProdConsoleCalls(bundleName, content) {
  // Use regexes that match standalone console.log/debug/info calls
  // but NOT property accesses like `.console.log(` (from third-party bundles).
  // Allow a small threshold for third-party library references that esbuild's
  // `pure` option can't strip (e.g. function-reference patterns like n=>console.log(n)).
  const MAX_ALLOWED = 5; // tolerance for third-party residue
  const disallowed = [
    { label: 'console.log(', regex: /(?<!\.)console\.log\(/g },
    { label: 'console.debug(', regex: /(?<!\.)console\.debug\(/g },
    { label: 'console.info(', regex: /(?<!\.)console\.info\(/g },
  ];
  let totalCount = 0;
  const violations = [];
  for (const { label, regex } of disallowed) {
    const matches = [...content.matchAll(regex)];
    totalCount += matches.length;
    if (matches.length > 0) violations.push({ label, count: matches.length });
  }
  if (totalCount > MAX_ALLOWED) {
    console.error(`   ❌ Production bundle contains ${totalCount} disallowed console calls (max ${MAX_ALLOWED}):`);
    violations.forEach(({ label, count }) => console.error(`      - ${label} ×${count}`));
    console.error(`   Fix: ensure the build uses esbuild 'pure' (or equivalent) for console.log/debug/info.\n`);
    return false;
  }
  if (totalCount > 0) {
    console.log(`   ⚠️  ${totalCount} residual console ref(s) from third-party deps (within threshold of ${MAX_ALLOWED})`);
  }
  return true;
}

function assertNoSourcemapsInDist() {
  const distPath = path.join(process.cwd(), 'dist');
  if (!fs.existsSync(distPath)) return true;
  const distFiles = fs.readdirSync(distPath);
  const maps = distFiles.filter((f) => f.endsWith('.map'));
  if (maps.length > 0) {
    console.error(`   ❌ Release build left sourcemaps in dist/:`);
    maps.forEach((f) => console.error(`      - dist/${f}`));
    console.error(`   Fix: run release builds with --no-sourcemap and/or delete stale maps.\n`);
    return false;
  }
  return true;
}

// Define critical features that MUST be in the bundle
const CRITICAL_FEATURES = {
  webviewJs: {
    file: 'dist/webview.js',
    required: [
      'image-resize-handle', // New resize handles
      'mermaid-split-wrapper', // Mermaid support
      'link-dialog', // Optimized link dialog
      'insertWorkspaceImage', // Image handling
      'imageContextMenu', // Image context menu (registerEditorFeature id; survives minification)
    ],
  },
  webviewCss: {
    file: 'dist/webview.css',
    required: [
      '.image-resize-handle',
      '.mermaid-split-wrapper',
      '.link-dialog',
      '.markdown-image',
    ],
  },
  extensionJs: {
    file: 'dist/extension.js',
    required: [
      'searchFiles', // For file link dialog
      'browseLocalFile', // For file link dialog
      'revealImageInOS', // Image menu action
    ],
  },
  // Spec 166 / ADR 0020: Mermaid's parser, loaded on demand by the engine bundles. Missing = every Mermaid check says "not available".
  mermaidParseJs: {
    file: 'dist/side-bundles/mermaid-parse.js',
    required: ['No diagram type detected'],
  },
  // Spec 168 / ADR 0020: the OpenFlowKit engine, loaded on demand by the host. Missing = OFK diagrams show "not available".
  ofkEngineJs: {
    file: 'dist/side-bundles/ofk-engine.js',
    required: ['setDataReader', 'checkForValidation'],
  },
  // Spec 221: lazy 2D graph engine, loaded by the graph shell through FLOW_GRAPH_ENGINE.
  graphEngineJs: {
    file: 'dist/graph-engine.js',
    required: ['FLOW_GRAPH_ENGINE', 'setVisibleGraph'],
  },
  // ADR 0022: the headless CLI bundle, run directly or published as flow-md-cli.
  cliJs: {
    file: 'dist/cli/flow.cjs',
    required: ['Workflow recipes', 'cli-storage'],
  },
};

/**
 * dist/icons/ (spec 121, contract C2): index.json and one glyph file per SVG
 * set must exist and parse, the index must list icons for every set, and the
 * attribution notice (FR-041) must ship with them.
 */
function assertIconAssets() {
  const {
    ICON_SET_IDS,
    SVG_ICON_SET_IDS,
    ICON_ASSET_DIR,
    ICON_INDEX_FILE,
    NOTICE_FILE,
    iconSetFileName,
  } = require('./lib/iconAssets');
  const dir = path.join(process.cwd(), 'dist', ICON_ASSET_DIR);
  const rel = (f) => `dist/${ICON_ASSET_DIR}/${f}`;
  const problems = [];
  const readJson = (file) => {
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) {
      problems.push(`${rel(file)} not found`);
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (e) {
      problems.push(`${rel(file)} is not valid JSON (${e.message})`);
      return null;
    }
  };

  console.log(`📦 Checking icon assets (dist/${ICON_ASSET_DIR}/)`);
  const index = readJson(ICON_INDEX_FILE);
  if (index) {
    const icons = Array.isArray(index.icons) ? index.icons : [];
    for (const set of ICON_SET_IDS) {
      const n = icons.filter((t) => Array.isArray(t) && t[0] === set).length;
      if (n === 0) problems.push(`${rel(ICON_INDEX_FILE)} has no entries for set "${set}"`);
    }
  }
  for (const set of SVG_ICON_SET_IDS) {
    const glyphs = readJson(iconSetFileName(set));
    if (glyphs && (!glyphs.icons || Object.keys(glyphs.icons).length === 0)) {
      problems.push(`${rel(iconSetFileName(set))} has no glyphs`);
    }
  }
  if (!fs.existsSync(path.join(dir, NOTICE_FILE))) problems.push(`${rel(NOTICE_FILE)} not found`);

  if (problems.length > 0) {
    console.error(`   ❌ ${problems.length} icon asset problem(s):`);
    problems.forEach((p) => console.error(`      - ${p}`));
    console.error('   Fix: rebuild with node scripts/build-webview.js (generates dist/icons/).\n');
    return false;
  }
  console.log(`   ✅ index + ${SVG_ICON_SET_IDS.length} glyph sets present\n`);
  return true;
}

/**
 * dist/skills/ (spec 159): every bundled skill folder under skills/ must ship
 * with its SKILL.md and flow-skill.json, or the Add skill command offers nothing.
 */
function assertBundledSkills() {
  const src = path.join(process.cwd(), 'skills');
  const dest = path.join(process.cwd(), 'dist', 'skills');
  console.log('📦 Checking bundled agent skills (dist/skills/)');
  const names = fs.existsSync(src)
    ? fs.readdirSync(src, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    : [];
  const problems = names.length === 0 ? ['skills/ has no skill folders'] : [];
  for (const name of names) {
    for (const file of ['SKILL.md', 'flow-skill.json']) {
      if (!fs.existsSync(path.join(dest, name, file))) problems.push(`dist/skills/${name}/${file} not found`);
    }
  }
  if (problems.length > 0) {
    console.error(`   ❌ ${problems.length} bundled skill problem(s):`);
    problems.forEach((p) => console.error(`      - ${p}`));
    console.error('   Fix: run npm run vendor:copy (copies skills/ to dist/skills/).\n');
    return false;
  }
  console.log(`   ✅ ${names.length} skill(s) present\n`);
  return true;
}

/**
 * Bundled plugins (scripts/copy-plugins-to-dist.js): every folder under plugins/
 * must appear in dist/plugins/ with its plugin.json.
 */
function assertBundledPlugins() {
  const src = path.join(process.cwd(), 'plugins');
  const dest = path.join(process.cwd(), 'dist', 'plugins');
  console.log('📦 Checking bundled plugins (dist/plugins/)');
  const names = fs.existsSync(src)
    ? fs.readdirSync(src, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
    : [];
  const problems = names.length === 0 ? ['plugins/ has no plugin folders'] : [];
  for (const name of names) {
    if (!fs.existsSync(path.join(dest, name, 'plugin.json'))) {
      problems.push(`dist/plugins/${name}/plugin.json not found`);
    }
  }
  if (problems.length > 0) {
    console.error(`   ❌ ${problems.length} bundled plugin problem(s):`);
    problems.forEach((p) => console.error(`      - ${p}`));
    console.error('   Fix: run npm run vendor:copy (copies plugins/ to dist/plugins/).\n');
    return false;
  }
  console.log(`   ✅ ${names.length} plugin(s) present\n`);
  return true;
}

/**
 * Semantic index (spec 165): the worker bundle and the onnxruntime-web wasm
 * it loads from dist/vendor/ort/ must ship, or semantic search cannot start.
 */
function assertSemanticWorker() {
  console.log('📦 Checking semantic index worker (dist/semantic-worker.js, dist/vendor/ort/)');
  const files = [
    'dist/semantic-worker.js',
    'dist/vendor/ort/ort-wasm-simd-threaded.wasm',
    'dist/vendor/ort/ort-wasm-simd-threaded.mjs',
  ];
  const problems = files.filter((f) => !fs.existsSync(path.join(process.cwd(), f))).map((f) => `${f} not found`);
  if (problems.length > 0) {
    console.error(`   ❌ ${problems.length} semantic worker problem(s):`);
    problems.forEach((p) => console.error(`      - ${p}`));
    console.error('   Fix: rebuild with node scripts/build-extension.js.\n');
    return false;
  }
  console.log(`   ✅ ${files.length} file(s) present\n`);
  return true;
}

let hasErrors = false;
let hasWarnings = false;

console.log('\n🔍 Verifying build outputs...\n');

if (!assertBundledSkills()) {
  hasErrors = true;
}

if (!assertNoSourcemapsInDist()) {
  process.exit(1);
}

if (!assertIconAssets()) {
  hasErrors = true;
}

if (!assertSemanticWorker()) {
  hasErrors = true;
}

if (!assertBundledPlugins()) {
  hasErrors = true;
}

// Runtime assets emitted by the extension/webview builders beyond the bundle
// JS/CSS (budget presence covers the bundles themselves).
function assertRuntimeAssets() {
  const files = [
    'dist/mermaid.min.js',
    'dist/emoji-data.json',
    'dist/index.aff',
    'dist/index.dic',
    'dist/resvg.wasm',
    'dist/sql-wasm.wasm',
    'dist/ironcalc_bg.wasm',
    'dist/ironcalc_xlsx_bg.wasm',
    'dist/node_modules/flexsearch/package.json',
    'dist/node_modules/flexsearch/dist/flexsearch.bundle.min.js',
    'dist/cli/sql-wasm.wasm',
    'dist/pdfjs/pdf.worker.min.mjs',
    'dist/ooxml/docx_parser_bg.wasm',
    'dist/ooxml/pptx_parser_bg.wasm',
    'dist/excalidraw-assets/fonts/Virgil/Virgil-Regular.woff2',
  ];
  const dirs = ['dist/pdfjs/cmaps', 'dist/pdfjs/standard_fonts', 'dist/excalidraw-assets/fonts'];
  console.log('📦 Checking emitted runtime assets');
  const missing = files.filter((f) => !fs.existsSync(path.join(process.cwd(), f)));
  const emptyDirs = dirs.filter((d) => {
    const p = path.join(process.cwd(), d);
    return !fs.existsSync(p) || fs.readdirSync(p).length === 0;
  });
  if (missing.length > 0 || emptyDirs.length > 0) {
    console.error(`   ❌ ${missing.length + emptyDirs.length} runtime asset problem(s):`);
    missing.forEach((f) => console.error(`      - ${f} not found`));
    emptyDirs.forEach((d) => console.error(`      - ${d}/ missing or empty`));
    console.error('   Fix: run the release build (check copy step warnings above).\n');
    return false;
  }
  console.log(`   ✅ ${files.length} file(s) and ${dirs.length} dir(s) present\n`);
  return true;
}

if (!assertRuntimeAssets()) {
  hasErrors = true;
}

// Spec 168 / ADR 0020: the OpenFlowKit engine's data and the PNG fonts.
function assertOfkAssets() {
  const files = [
    'dist/side-bundles/ofk-data/grammar.md',
    'dist/side-bundles/ofk-data/icons.json',
    'dist/ofk-canvas/index.html',
    'dist/fonts/Inter-Regular.ttf',
    'dist/fonts/Inter-SemiBold.ttf',
    'dist/fonts/OFL.txt',
  ];
  console.log('📦 Checking OpenFlowKit assets');
  const canvasCheck = guards.verifyCanvasDist({
    root: process.cwd(),
    lock: OFK_LOCK,
    requireMode: REQUIRE_OFK_CANVAS,
  });
  if (REQUIRE_OFK_CANVAS) {
    canvasCheck.problems.forEach((p) => console.error(`   ❌ ${p}`));
    if (canvasCheck.problems.length > 0) {
      console.error(
        '   Fix: run npm run fetch:ofk-canvas if the pinned checkout is missing, then rebuild (release builds use the --require canvas build).\n',
      );
      return false;
    }
  } else {
    canvasCheck.warnings.forEach((w) => console.warn(`   ⚠️  ${w}`));
  }
  const missing = files.filter((f) => !fs.existsSync(path.join(process.cwd(), f)));
  if (missing.length > 0) {
    missing.forEach((f) => console.error(`   ❌ ${f} not found`));
    console.error('   Fix: run npm run build:ofk-canvas (needs the pinned external OpenFlowKit checkout), build-side-bundles.js (ofk-data) and build-extension.js (fonts).\n');
    return false;
  }
  console.log('   ✅ ofk-data, ofk-canvas and Inter fonts present\n');
  return true;
}

if (!assertOfkAssets()) {
  hasErrors = true;
}

// What vsce would put in the .vsix: no scratch output or credentials.
function assertPackagedFiles() {
  const { execSync } = require('child_process');
  const { findForbiddenPackagedFiles } = require('./lib/packaging');
  console.log('📦 Checking files the .vsix would contain (vsce ls)');
  let listing;
  try {
    listing = execSync('npx vsce ls --no-dependencies', { cwd: process.cwd(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    console.error(`   ❌ vsce ls failed: ${err.message}\n`);
    return false;
  }
  const forbidden = findForbiddenPackagedFiles(listing.split('\n'));
  if (forbidden.length > 0) {
    console.error(`   ❌ ${forbidden.length} file(s) must not ship:`);
    forbidden.slice(0, 20).forEach((f) => console.error(`      - ${f.path} (${f.reason})`));
    console.error('   Fix: exclude them in .vscodeignore.\n');
    return false;
  }
  const canvasCheck = guards.verifyCanvasPackagedFiles({
    listingLines: listing.split(/\r?\n/),
    canvasDir: path.join(process.cwd(), 'dist', 'ofk-canvas'),
    requireMode: REQUIRE_OFK_CANVAS,
  });
  if (REQUIRE_OFK_CANVAS) {
    if (canvasCheck.problems.length > 0) {
      console.error(`   ❌ ${canvasCheck.problems.length} packaged OpenFlowKit canvas problem(s):`);
      canvasCheck.problems.forEach((p) => console.error(`      - ${p}`));
      console.error('   Fix: rebuild with npm run build:release and check .vscodeignore does not exclude dist/ofk-canvas.\n');
      return false;
    }
  } else {
    canvasCheck.warnings.forEach((w) => console.warn(`   ⚠️  ${w}`));
  }
  const canvasEntries =
    REQUIRE_OFK_CANVAS || canvasCheck.warnings.length === 0;
  console.log(
    canvasEntries
      ? '   ✅ no scratch output or credentials; OpenFlowKit canvas files listed\n'
      : '   ✅ no scratch output or credentials\n',
  );
  return true;
}

if (!assertPackagedFiles()) {
  hasErrors = true;
}

// Check each feature bundle
for (const [bundleName, config] of Object.entries(CRITICAL_FEATURES)) {
  const filePath = path.join(process.cwd(), config.file);

  console.log(`📦 Checking ${bundleName} (${config.file})`);

  if (!fs.existsSync(filePath)) {
    console.error(`   ❌ File not found: ${config.file}`);
    hasErrors = true;
    continue;
  }

  const content = fs.readFileSync(filePath, 'utf8');

  // Sanity check: release/production bundles must not contain noisy console methods.
  // We keep console.warn/error for diagnostics, but log/debug/info should be stripped.
  if (bundleName === 'webviewJs' || bundleName === 'extensionJs' || bundleName === 'graphEngineJs') {
    if (!assertNoProdConsoleCalls(bundleName, content)) {
      hasErrors = true;
      continue;
    }
  }

  const missing = [];
  const found = [];

  for (const feature of config.required) {
    // For CSS classes, check with and without minification
    const searchTerm = feature.startsWith('.')
      ? feature.slice(1) // Remove the dot for searching
      : feature;

    if (content.includes(searchTerm)) {
      found.push(feature);
    } else {
      missing.push(feature);
    }
  }

  if (missing.length > 0) {
    console.error(`   ❌ Missing ${missing.length} critical features:`);
    missing.forEach(f => console.error(`      - ${f}`));
    hasErrors = true;
  }

  if (found.length > 0) {
    console.log(`   ✅ Found ${found.length}/${config.required.length} features`);
  }

  console.log('');
}

// File size checks
console.log('📊 Bundle sizes:');
const sizeChecks = [
  { file: 'dist/webview.js', min: 100000, max: 15000000 },
  { file: 'dist/webview.css', min: 10000, max: 500000 },
  { file: 'dist/extension.js', min: 50000, max: 12000000 },
];

for (const check of sizeChecks) {
  const filePath = path.join(process.cwd(), check.file);
  if (fs.existsSync(filePath)) {
    const stats = fs.statSync(filePath);
    const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
    const sizeKB = (stats.size / 1024).toFixed(0);

    if (stats.size < check.min) {
      console.warn(`   ⚠️  ${check.file}: ${sizeKB}KB (suspiciously small)`);
      hasWarnings = true;
    } else if (stats.size > check.max) {
      console.warn(`   ⚠️  ${check.file}: ${sizeMB}MB (suspiciously large)`);
      hasWarnings = true;
    } else {
      console.log(`   ✅ ${check.file}: ${sizeKB}KB`);
    }
  }
}

console.log('');

// Byte budgets (spec 145, ADR 0012): every shipped bundle stays within its
// budget in scripts/lib/bundleBudgets.js (release size + headroom).
function directoryBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? directoryBytes(full) : fs.statSync(full).size;
  }
  return total;
}

function measureBundles() {
  const dist = path.join(process.cwd(), 'dist');
  const sizes = {};
  if (!fs.existsSync(dist)) return sizes;
  for (const name of fs.readdirSync(dist)) {
    if (/\.(js|css)$/.test(name)) sizes[name] = fs.statSync(path.join(dist, name)).size;
  }
  for (const name of ['mermaid-parse.js', 'ofk-engine.js']) {
    const file = path.join(dist, 'side-bundles', name);
    if (fs.existsSync(file)) sizes[`side-bundles/${name}`] = fs.statSync(file).size;
  }
  const cli = path.join(dist, 'cli', 'flow.cjs');
  if (fs.existsSync(cli)) sizes['cli/flow.cjs'] = fs.statSync(cli).size;
  const ofkData = path.join(dist, 'side-bundles', 'ofk-data');
  if (fs.existsSync(ofkData)) sizes['side-bundles/ofk-data'] = directoryBytes(ofkData);
  const canvas = path.join(dist, 'ofk-canvas');
  if (fs.existsSync(canvas)) sizes['ofk-canvas'] = directoryBytes(canvas);
  return sizes;
}

console.log('📏 Bundle byte budgets:');
const {
  checkBundleBudgets,
  findMissingBundles,
  formatBudgetFailures,
  checkEagerJsBudget,
  formatEagerJsFailure,
  EAGER_JS_P1_HARD_BUDGET,
} = require('./lib/bundleBudgets');
const bundleSizes = measureBundles();
const missingBundles = findMissingBundles(bundleSizes);
if (missingBundles.length > 0) {
  console.error(`   ❌ ${missingBundles.length} expected bundle(s) not built:`);
  missingBundles.forEach((name) => console.error(`      - ${name}`));
  console.error('   Fix: run the full release build (check build/copy warnings above).\n');
  hasErrors = true;
}
const budgetResult = checkBundleBudgets(bundleSizes);
if (budgetResult.ok) {
  console.log('   ✅ every bundle is within its byte budget\n');
} else {
  console.error(`   ❌ ${budgetResult.failures.length} bundle(s) over budget:`);
  console.error(formatBudgetFailures(budgetResult.failures).replace(/^/gm, '      - '));
  console.error('   Fix: shrink the bundle, or raise its budget in scripts/lib/bundleBudgets.js with a reason.\n');
  hasErrors = true;
}

// Eager JavaScript budget (spec 235 P0 ratchet toward the P1 hard gate).
const eagerResult = checkEagerJsBudget(bundleSizes);
if (eagerResult.ok) {
  console.log(
    `   \u2713 eager JS ${eagerResult.total} bytes <= ${eagerResult.budget} (P0 ratchet; P1 hard gate ${EAGER_JS_P1_HARD_BUDGET})\n`,
  );
} else {
  console.error(`   \u2717 eager JS over budget:`);
  console.error(`      - ${formatEagerJsFailure(eagerResult)}`);
  console.error('   Fix: reduce eager JS, or update staged budget in scripts/lib/bundleBudgets.js with approval.\n');
  hasErrors = true;
}

// Final summary
if (hasErrors) {
  console.error('❌ Build verification FAILED (see errors above).\n');
  process.exit(1);
} else if (hasWarnings) {
  console.warn('⚠️  Build verification passed with warnings\n');
  process.exit(0);
} else {
  console.log('✅ Build verification PASSED - all critical features present!\n');
  process.exit(0);
}
