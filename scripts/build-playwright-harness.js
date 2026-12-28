#!/usr/bin/env node

/**
 * Build Script for Playwright Test Harness
 *
 * Bundles src/__tests__/playwright/harness/editor-harness.ts
 * into src/__tests__/playwright/harness/editor-harness.js so
 * index.html can load it as a plain script (no module bundler needed at runtime).
 *
 * Usage:
 *   node scripts/build-playwright-harness.js
 *   node scripts/build-playwright-harness.js --watch
 */

const esbuild = require("esbuild");
const path = require("path");
const fs = require("fs");
const { writeIconAssets, ICON_ASSET_DIR } = require("./lib/iconAssets");

const isWatch = process.argv.includes("--watch");

/** Same Excalidraw CDN font-fallback strip as build-webview.js. */
const dropExcalidrawCdnFontFallbackPlugin = {
  name: "drop-excalidraw-cdn-font-fallback",
  setup(build) {
    build.onLoad(
      { filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/].*\.js$/ },
      async (args) => {
        const source = await fs.promises.readFile(args.path, "utf8");
        if (!source.includes("ASSETS_FALLBACK_URL")) return undefined;
        const patched = source.replace(
          /return (\w+)\.push\(new URL\([^()]*,\s*\w+\.ASSETS_FALLBACK_URL\)\),\s*\1\}/g,
          "return $1}",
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
        return { contents: patched, loader: "js" };
      },
    );
  },
};

const sharedOptions = {
  bundle: true,
  format: "iife",
  platform: "browser",
  sourcemap: true,
  loader: {
    ".css": "empty", // strip CSS imports — not needed for logic tests
    ".ttf": "empty",
    ".wasm": "file", // WASM files are served separately, not inlined
  },
  tsconfigRaw: {
    compilerOptions: {
      jsx: "react-jsx",
      experimentalDecorators: true,
    },
  },
  // TipTap optional peer deps — not used, shim to empty
  external: [
    "@tiptap/extension-collaboration",
    "@tiptap/y-tiptap",
    "@tiptap/extension-node-range",
  ],
};

/**
 * Same shims as build-webview.js's shimOptionalDependenciesPlugin for the
 * TipTap optional peers (unused, but @tiptap/extension-drag-handle imports
 * them). Needed by harnesses that mount the production extension list.
 */
const OPTIONAL_TIPTAP_SHIMS = {
  "@tiptap/extension-collaboration": `
    export const isChangeOrigin = () => false;
  `,
  "@tiptap/y-tiptap": `
    export const absolutePositionToRelativePosition = () => null;
    export const relativePositionToAbsolutePosition = () => null;
    export const ySyncPluginKey = { key: 'ySync', getState: () => null };
  `,
  "@tiptap/extension-node-range": `
    export const getSelectionRanges = () => [];
    export const isNodeRangeSelection = (v) => v instanceof NodeRangeSelection;
    export class NodeRangeSelection {}
  `,
};

const shimOptionalTipTapDepsPlugin = {
  name: "shim-optional-tiptap-deps",
  setup(build) {
    for (const mod of Object.keys(OPTIONAL_TIPTAP_SHIMS)) {
      build.onResolve(
        { filter: new RegExp(`^${mod.replace(/\//g, "\\/")}$`) },
        () => ({
          path: mod,
          namespace: "optional-tiptap-dep",
        }),
      );
    }
    build.onLoad(
      { filter: /.*/, namespace: "optional-tiptap-dep" },
      (args) => ({
        contents: OPTIONAL_TIPTAP_SHIMS[args.path],
        loader: "js",
      }),
    );
  },
};

/** Same render-worker host stub as scripts/build-webview.js (Office viewer). */
const stubOoxmlWorkerHostsPluginForHarness = {
  name: "stub-ooxml-worker-hosts",
  setup(build) {
    build.onResolve(
      { filter: /^\.\/render-worker-host-[^/]+\.js$/ },
      (args) => {
        if (
          !args.importer.replaceAll("\\", "/").includes("@silurus/ooxml/dist/")
        ) {
          return undefined;
        }
        return { path: args.path, namespace: "stub-ooxml-worker-host" };
      },
    );
    build.onLoad({ filter: /.*/, namespace: "stub-ooxml-worker-host" }, () => ({
      contents:
        "export function createRenderWorker() { throw new Error('[ooxml] worker rendering is not used in the Flow Office viewer'); }",
      loader: "js",
    }));
  },
};

const entries = [
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/editor-meta-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/editor-meta-harness.js",
    ),
    label: "editor-meta-harness",
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/editor-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/editor-harness.js",
    ),
    label: "editor-harness",
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/wikilinks-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/wikilinks-harness.js",
    ),
    label: "wikilinks-harness",
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/block-menu-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/block-menu-harness.js",
    ),
    label: "block-menu-harness",
    plugins: [shimOptionalTipTapDepsPlugin],
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/toc-pane-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/toc-pane-harness.js",
    ),
    label: "toc-pane-harness",
  },
  {
    entryPoints: [
      path.resolve(__dirname, "../src/webview/settings/settingsPanelEntry.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/settings-harness.js",
    ),
    label: "settings-harness",
  },
  {
    // Every shared UI component on one page, for the component-gallery visual spec.
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/gallery-harness.tsx",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/gallery-harness.js",
    ),
    label: "gallery-harness",
  },
  {
    // The real main toolbar over a TipTap editor, for toolbar-layout.spec.ts (spec 124).
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/toolbar-harness.tsx",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/toolbar-harness.js",
    ),
    label: "toolbar-harness",
    plugins: [shimOptionalTipTapDepsPlugin],
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/serialization-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/serialization-harness.js",
    ),
    label: "serialization-harness",
  },
  {
    // Production extension list + load/save pipeline, for the @roundtrip
    // syntax-registry suite (spec 120, FR-003).
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/syntax-roundtrip-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/syntax-roundtrip-harness.js",
    ),
    label: "syntax-roundtrip-harness",
    // The production list includes DragHandle, which imports these optional
    // TipTap peers. Left external they become a runtime `require()` that
    // throws in an IIFE bundle, so shim them exactly as build-webview.js does.
    external: [],
    plugins: [shimOptionalTipTapDepsPlugin],
  },
  {
    // Agent edit review (spec 142): production extensions + review wiring.
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/agent-review-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/agent-review-harness.js",
    ),
    label: "agent-review-harness",
    external: [],
    plugins: [shimOptionalTipTapDepsPlugin],
  },
  {
    // Review comments (spec 203): production editor, Review tab and dialogs.
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/review-comments-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/review-comments-harness.js",
    ),
    label: "review-comments-harness",
    external: [],
    plugins: [shimOptionalTipTapDepsPlugin],
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/spell-check-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/spell-check-harness.js",
    ),
    label: "spell-check-harness",
  },
  {
    entryPoints: [
      path.resolve(__dirname, "../src/webview/spreadsheet-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/spreadsheet-harness.js",
    ),
    label: "spreadsheet-harness",
    // WASM binary is copied separately — reference it via window.FLOW_WASM_URI
  },
  {
    // Real Flow Sheets entry point (spec 231); CSS comes from
    // dist/sheet-panel.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/spreadsheet-panel/sheet.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/sheet-panel-harness.js",
    ),
    label: "sheet-panel-harness",
  },
  {
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/ironcalc-embed-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/ironcalc-embed-harness.js",
    ),
    label: "ironcalc-embed-harness",
    // Bundles the real mountIronCalcEmbed() used by spreadsheet blocks in the
    // markdown editor, so browser-level tests exercise production code, not
    // a re-implementation. WASM binary copied separately, see FLOW_WASM_URI.
  },
  {
    // The real PDF viewer entry point; CSS comes from dist/pdf-panel.css via
    // copyWebviewCssToHarness, the worker/data files via copyPdfjsToHarness.
    entryPoints: [path.resolve(__dirname, "../src/webview/pdf-panel/index.ts")],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/pdf-panel-harness.js",
    ),
    label: "pdf-panel-harness",
  },
  {
    // The real Office viewer entry point (spec 180); CSS comes from
    // dist/office-panel.css, parser WASM from copyOoxmlToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/office-panel/index.ts"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/office-panel-harness.js",
    ),
    label: "office-panel-harness",
    define: { "import.meta.url": "document.baseURI" },
    plugins: [
      shimOptionalTipTapDepsPlugin,
      stubOoxmlWorkerHostsPluginForHarness,
    ],
  },
  {
    // The real diagram viewer entry point (spec 170); CSS comes from
    // dist/diagram-viewer.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/diagram-viewer-panel/index.ts"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/diagram-viewer-harness.js",
    ),
    label: "diagram-viewer-harness",
  },
  {
    // The real wide-page margin logic (spec 215) on a paper card; CSS comes
    // from dist/webview.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/page-margins-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/page-margins-harness.js",
    ),
    label: "page-margins-harness",
  },
  {
    // The real preview-first CLI diagram file editor; CSS comes from
    // dist/cli-diagram-panel.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/cli-diagram-panel/index.ts"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/cli-diagram-panel-harness.js",
    ),
    label: "cli-diagram-panel-harness",
  },
  {
    // The real BPMN editor panel; CSS comes from dist/bpmn-panel.css.
    entryPoints: [path.resolve(__dirname, "../src/webview/bpmn-panel/index.tsx")],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/bpmn-panel-harness.js",
    ),
    label: "bpmn-panel-harness",
  },
  {
    // The real DMN editor panel; CSS comes from dist/dmn-panel.css.
    entryPoints: [path.resolve(__dirname, "../src/webview/dmn-panel/index.tsx")],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/dmn-panel-harness.js",
    ),
    label: "dmn-panel-harness",
  },
  {
    // The real Form designer panel; CSS comes from dist/form-panel.css.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/form-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/form-panel-harness.js",
    ),
    label: "form-panel-harness",
  },
  {
    // The real .ofk custom text editor; CSS comes from
    // dist/ofk-file-editor.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/features/ofkFileEditor.ts"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/ofk-file-editor-harness.js",
    ),
    label: "ofk-file-editor-harness",
  },
  {
    // The real HTML outline panel entry point (spec 158); CSS comes from
    // dist/html-outline-panel.css via copyWebviewCssToHarness.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/html-outline-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/html-outline-harness.js",
    ),
    label: "html-outline-harness",
  },
  {
    // The real Skills Library entry point (spec 157); CSS from dist/skills-panel.css.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/skills-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/skills-panel-harness.js",
    ),
    label: "skills-panel-harness",
  },
  {
    // The real Flow Home entry point (spec 160); CSS from dist/home-panel.css.
    entryPoints: [
      path.resolve(__dirname, "../src/webview/home-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/home-panel-harness.js",
    ),
    label: "home-panel-harness",
  },
  {
    // The production editor statusbar with the theme picker (spec 001-themes).
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/theme-switcher-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/theme-switcher-harness.js",
    ),
    label: "theme-switcher-harness",
  },
  {
    // Production DOM controls for theme contrast acceptance (spec 204-theme-contrast).
    entryPoints: [
      path.resolve(
        __dirname,
        "../src/__tests__/playwright/harness/theme-controls-harness.ts",
      ),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/theme-controls-harness.js",
    ),
    label: "theme-controls-harness",
  },
  {
    entryPoints: [
      path.resolve(__dirname, "../src/webview/excalidraw-panel/index.tsx"),
    ],
    outfile: path.resolve(
      __dirname,
      "../src/__tests__/playwright/harness/excalidraw-harness.js",
    ),
    label: "excalidraw-harness",
    plugins: [
      dropExcalidrawCdnFontFallbackPlugin,
      {
        name: "resolve-excalidraw-css",
        setup(build) {
          build.onResolve(
            { filter: /excalidraw\/dist\/prod\/index\.css/ },
            () => ({
              path: "excalidraw-css-stub",
              namespace: "css-stub",
            }),
          );
          build.onLoad({ filter: /.*/, namespace: "css-stub" }, () => ({
            contents: "",
            loader: "css",
          }));
        },
      },
    ],
  },
];

/**
 * Copy compiled webview CSS into harness/_css/ so visual-regression pages can
 * <link> the *real* stylesheet locally. The static test server (`serve`) clamps
 * parent-path traversal (../../../webview/*.css → 404), so faithful visual specs
 * require the CSS to live inside the served harness directory.
 *
 * These are build artifacts (git-ignored via harness/_css/.gitignore). Generated
 * CSS must be built first (npm run build:webview:debug); missing files warn.
 */
function copyWebviewCssToHarness() {
  const webview = path.join(__dirname, "..", "src", "webview");
  const cssDir = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
    "_css",
  );
  fs.mkdirSync(cssDir, { recursive: true });
  const dist = path.join(__dirname, "..", "dist");
  const codicons = path.join(
    __dirname,
    "..",
    "node_modules",
    "@vscode",
    "codicons",
    "dist",
  );
  const files = [
    ["editor.generated.css", path.join(webview, "editor.generated.css")],
    // Codicons from the package; the font sits next to the CSS so its
    // relative url("./codicon.ttf?…") resolves under the static server.
    ["codicon.css", path.join(codicons, "codicon.css")],
    ["codicon.ttf", path.join(codicons, "codicon.ttf")],
    [
      "settingsPanel.generated.css",
      path.join(webview, "settings", "settingsPanel.generated.css"),
    ],
    [
      "graphWebview.generated.css",
      path.join(webview, "graph-panel", "graphWebview.generated.css"),
    ],
    // Real compiled output — same bytes VS Code's webview loads. Needed by
    // spreadsheet.html so visual/font specs exercise the *actual* combined
    // stylesheet (Flow tokens + @ironcalc/workbook's own CSS), not a
    // hand-typed subset. The spreadsheet-harness.js build above strips CSS
    // imports (`.css: 'empty'`) since it's a separate esbuild bundle, so
    // without this copy the harness would never load @ironcalc/workbook's
    // stylesheet at all — which is how a real font regression (IronCalc's
    // --typography-font-family shipping with no fallback fonts) went
    // undetected by this suite.
    ["webview.css", path.join(dist, "webview.css")],
    ["spreadsheet-panel.css", path.join(dist, "spreadsheet-panel.css")],
    ["sheet-panel.css", path.join(dist, "sheet-panel.css")],
    ["pdf-panel.css", path.join(dist, "pdf-panel.css")],
    ["office-panel.css", path.join(dist, "office-panel.css")],
    ["diagram-viewer.css", path.join(dist, "diagram-viewer.css")],
    ["cli-diagram-panel.css", path.join(dist, "cli-diagram-panel.css")],
    ["bpmn-panel.css", path.join(dist, "bpmn-panel.css")],
    ["dmn-panel.css", path.join(dist, "dmn-panel.css")],
    ["form-panel.css", path.join(dist, "form-panel.css")],
    ["ofk-file-editor.css", path.join(dist, "ofk-file-editor.css")],
    ["html-outline-panel.css", path.join(dist, "html-outline-panel.css")],
    ["skills-panel.css", path.join(dist, "skills-panel.css")],
    ["home-panel.css", path.join(dist, "home-panel.css")],
    // Settings styles live in two places (Tailwind output plus chrome/settings/settings.css);
    // only the bundled dist file has both.
    ["settings.css", path.join(dist, "settings.css")],
  ];
  for (const [name, src] of files) {
    if (fs.existsSync(src)) {
      if (name === "codicon.css") {
        // In the bundles codicons sit in the vendor cascade layer
        // (editor.vendor.css, shared/layers.css). A <link> cannot set a layer,
        // so wrap the copy, or the harness would let codicons beat Flow CSS.
        const css = fs.readFileSync(src, "utf8");
        fs.writeFileSync(
          path.join(cssDir, name),
          `@layer vendor {\n${css}\n}\n`,
        );
        console.log(`✅ ${name} → harness/_css/ (vendor layer)`);
        continue;
      }
      fs.copyFileSync(src, path.join(cssDir, name));
      console.log(`✅ ${name} → harness/_css/`);
    } else {
      console.warn(
        `⚠️  ${name} not found (run build:webview:debug first) — visual specs needing it will be unstyled`,
      );
    }
  }
  // The live form embed card needs @bpmn-io/form-js's viewer stylesheet in the
  // widgets layer; wrap it like codicons because a <link> cannot set a layer.
  const formCss = path.join(
    __dirname,
    "..",
    "node_modules",
    "@bpmn-io",
    "form-js",
    "dist",
    "assets",
    "form-js.css",
  );
  if (fs.existsSync(formCss)) {
    fs.writeFileSync(
      path.join(cssDir, "form-js-viewer.css"),
      `@layer widgets {\n${fs.readFileSync(formCss, "utf8")}\n}\n`,
    );
    console.log("✅ form-js-viewer.css → harness/_css/ (widgets layer)");
  } else {
    console.warn("⚠️  @bpmn-io/form-js form-js.css not found");
  }
  // The copied stylesheets reference the bundled Inter / IBM Plex Mono files
  // by relative url() (woff2 and the hashed codicon/bpmn ttf); without them
  // every harness page logs font 404s.
  if (fs.existsSync(dist)) {
    for (const file of fs.readdirSync(dist)) {
      if (file.endsWith(".woff2") || file.endsWith(".ttf")) {
        fs.copyFileSync(path.join(dist, file), path.join(cssDir, file));
      }
    }
  }
}

/**
 * Generate the icon assets (spec 121, contract C2) into harness/icons/ so
 * harness pages can fetch them with `window.flowIconAssetsBaseUri = "icons"`
 * — the static server cannot reach dist/. Git-ignored via harness/icons/.gitignore.
 */
function writeIconAssetsToHarness() {
  const outDir = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
    ICON_ASSET_DIR,
  );
  const { files } = writeIconAssets(outDir);
  console.log(
    `✅ icon assets (${files.length} files) → harness/${ICON_ASSET_DIR}/`,
  );
}

function copyIronCalcWasmToHarness() {
  const wasmSrc = path.join(
    __dirname,
    "..",
    "node_modules",
    "@ironcalc",
    "wasm",
    "wasm_bg.wasm",
  );
  const harnessDir = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
  );
  const wasmDest = path.join(harnessDir, "ironcalc_bg.wasm");
  if (fs.existsSync(wasmSrc)) {
    fs.copyFileSync(wasmSrc, wasmDest);
    console.log("✅ ironcalc_bg.wasm → harness/");
  } else {
    console.warn(
      "⚠️  ironcalc wasm_bg.wasm not found — spreadsheet tests will fail",
    );
  }
}

/**
 * Self-host the drawing editor's fonts for excalidraw.html, exactly as the
 * extension does (build-webview.js copyExcalidrawAssets → EXCALIDRAW_ASSET_PATH).
 * Without them Excalidraw fetched its fonts from the esm.sh CDN on every
 * export, and under a parallel run that fetch could stall "Apply to document"
 * (exportToSvg inlines the fonts) until the mermaid-to-excalidraw tests timed
 * out. Git-ignored (harness/excalidraw-assets/).
 */
function copyExcalidrawFontsToHarness() {
  const src = path.join(
    __dirname,
    "..",
    "node_modules",
    "@excalidraw",
    "excalidraw",
    "dist",
    "prod",
    "fonts",
  );
  const dest = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
    "excalidraw-assets",
    "fonts",
  );
  if (fs.existsSync(src)) {
    fs.mkdirSync(dest, { recursive: true });
    fs.cpSync(src, dest, { recursive: true });
    console.log("✅ excalidraw fonts → harness/excalidraw-assets/");
  } else {
    console.warn(
      "⚠️  excalidraw fonts not found — drawing specs will fetch them from the network",
    );
  }
}

/** Serve the pdf.js worker and data files from the harness dir (see pdf-panel.html). */
function copyPdfjsToHarness() {
  const src = path.join(__dirname, "..", "dist", "pdfjs");
  const dest = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
    "pdfjs",
  );
  if (fs.existsSync(src)) {
    fs.cpSync(src, dest, { recursive: true });
    console.log("✅ pdfjs assets → harness/pdfjs/");
  } else {
    console.warn(
      "⚠️  dist/pdfjs not found (run build:webview:debug first) — PDF specs will fail",
    );
  }
}

/** Serve the Office parser WASM assets from the harness dir (see office-panel.html). */
function copyOoxmlToHarness() {
  const src = path.join(__dirname, "..", "dist", "ooxml");
  const dest = path.join(
    __dirname,
    "..",
    "src",
    "__tests__",
    "playwright",
    "harness",
    "ooxml",
  );
  if (fs.existsSync(src)) {
    fs.cpSync(src, dest, { recursive: true });
    console.log("✅ ooxml assets → harness/ooxml/");
  } else {
    console.warn(
      "⚠️  dist/ooxml not found (run build:webview:debug first) — Office specs will fail",
    );
  }
}

async function run() {
  if (isWatch) {
    const ctxs = await Promise.all(
      entries.map((e) =>
        esbuild.context({ ...sharedOptions, ...e, label: undefined }),
      ),
    );
    writeIconAssetsToHarness();
    copyExcalidrawFontsToHarness();
    copyPdfjsToHarness();
    copyOoxmlToHarness();
    await Promise.all(ctxs.map((ctx) => ctx.watch()));
    console.log("Watching all harnesses for changes...");
  } else {
    await Promise.all(
      entries.map(async (e) => {
        const { label, ...opts } = e;
        await esbuild.build({ ...sharedOptions, ...opts });
        console.log(`✅ ${label} built`);
      }),
    );
    copyIronCalcWasmToHarness();
    copyWebviewCssToHarness();
    writeIconAssetsToHarness();
    copyExcalidrawFontsToHarness();
    copyPdfjsToHarness();
    copyOoxmlToHarness();
  }
}

run().catch((err) => {
  console.error("❌ Harness build failed:", err);
  process.exit(1);
});
