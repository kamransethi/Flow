#!/usr/bin/env node
/**
 * Spec 235 Phase 0 evidence — esbuild metafile audit for the release webview
 * and extension host bundles. Spike harness only; writes evidence JSON and
 * does not touch dist/ (write:false).
 */
"use strict";

const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../../../..");
const OUT = path.resolve(__dirname, "../bundle-metafile-audit.json");

const shimOptionalDependenciesPlugin = {
  name: "shim-optional-deps",
  setup(build) {
    const shims = {
      "@tiptap/extension-collaboration": `export const isChangeOrigin = () => false;`,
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
      tldraw: `
        const lib = globalThis.tldraw || {};
        export const Tldraw = lib.Tldraw;
        export const createTLStore = lib.createTLStore;
        export const getSnapshot = lib.getSnapshot;
        export const loadSnapshot = lib.loadSnapshot;
        export const defaultUserPreferences = lib.defaultUserPreferences;
        export default lib;
      `,
      mermaid: `export default globalThis.mermaid;`,
    };
    for (const [module, content] of Object.entries(shims)) {
      if (module === "mermaid") continue;
      build.onResolve({ filter: new RegExp(`^${module.replace(/\//g, "\\/")}$`) }, () => ({
        path: module,
        namespace: "optional-dep",
      }));
    }
    build.onLoad({ filter: /.*/, namespace: "optional-dep" }, (args) => ({
      contents: shims[args.path],
      loader: "js",
    }));
    build.onResolve({ filter: /^mermaid$/ }, (args) => {
      const importerIsOurMermaidExtension = args.importer
        .split(path.sep)
        .join("/")
        .endsWith("src/webview/extensions/mermaid.ts");
      if (!importerIsOurMermaidExtension) return undefined;
      return { path: "mermaid", namespace: "optional-dep" };
    });
  },
};

const dropExcalidrawCdnFontFallbackPlugin = {
  name: "drop-excalidraw-cdn-font-fallback",
  setup(build) {
    build.onLoad({ filter: /@excalidraw[\\/]excalidraw[\\/]dist[\\/]prod[\\/].*\.js$/ }, async (args) => {
      const source = await fs.promises.readFile(args.path, "utf8");
      if (!source.includes("ASSETS_FALLBACK_URL")) return undefined;
      const patched = source.replace(
        /return (\w+)\.push\(new URL\([^()]*,\s*\w+\.ASSETS_FALLBACK_URL\)\),\s*\1\}/g,
        "return $1}",
      );
      if (patched === source) return { errors: [{ text: `Could not strip CDN fallback from ${args.path}` }] };
      return { contents: patched, loader: "js" };
    });
  },
};

const stubOoxmlWorkerHostsPlugin = {
  name: "stub-ooxml-worker-hosts",
  setup(build) {
    build.onResolve({ filter: /^\.\/render-worker-host-[^/]+\.js$/ }, (args) => {
      if (!args.importer.replaceAll("\\", "/").includes("@silurus/ooxml/dist/")) return undefined;
      return { path: args.path, namespace: "stub-ooxml-worker-host" };
    });
    build.onLoad({ filter: /.*/, namespace: "stub-ooxml-worker-host" }, () => ({
      contents:
        "export function createRenderWorker() { throw new Error('[ooxml] worker rendering is not used in the Flow Office viewer'); }",
      loader: "js",
    }));
  },
};

async function auditWebview() {
  const buildOptions = {
    entryPoints: [
      { in: "src/webview/editor.ts", out: "webview" },
      { in: "src/webview/settings/settingsPanelEntry.tsx", out: "settings" },
      { in: "src/webview/graph-panel/graphWebview.ts", out: "graph" },
      { in: "src/webview/spreadsheet-panel/index.tsx", out: "spreadsheet-panel" },
      { in: "src/webview/spreadsheet-panel/sheet.tsx", out: "sheet-panel" },
      { in: "src/webview/excalidraw-panel/index.tsx", out: "drawing-panel" },
      { in: "src/webview/bpmn-panel/index.tsx", out: "bpmn-panel" },
      { in: "src/webview/dmn-panel/index.tsx", out: "dmn-panel" },
      { in: "src/webview/form-panel/index.tsx", out: "form-panel" },
      { in: "src/webview/features/ofkFileEditor.ts", out: "ofk-file-editor" },
      { in: "src/webview/cli-diagram-panel/index.ts", out: "cli-diagram-panel" },
      { in: "src/webview/pdf-panel/index.ts", out: "pdf-panel" },
      { in: "src/webview/office-panel/index.ts", out: "office-panel" },
      { in: "src/webview/diagram-viewer-panel/index.ts", out: "diagram-viewer" },
      { in: "src/webview/html-outline-panel/index.tsx", out: "html-outline-panel" },
      { in: "src/webview/skills-panel/index.tsx", out: "skills-panel" },
      { in: "src/webview/home-panel/index.tsx", out: "home-panel" },
    ],
    absWorkingDir: ROOT,
    bundle: true,
    outdir: "dist",
    write: false,
    metafile: true,
    logLevel: "silent",
    format: "iife",
    target: ["es2020"],
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        emitDecoratorMetadata: false,
        useDefineForClassFields: false,
        jsx: "react-jsx",
      },
    },
    sourcemap: false,
    define: {
      __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
      __FLOW_DEPS__: JSON.stringify({}),
      "import.meta.url": "document.baseURI",
    },
    minify: true,
    treeShaking: true,
    loader: {
      ".css": "css",
      ".ttf": "file",
      ".woff2": "file",
      ".woff": "file",
      ".eot": "file",
      ".svg": "file",
      ".gif": "file",
    },
    external: [
      "@tiptap/extension-collaboration",
      "@tiptap/y-tiptap",
      "@tiptap/extension-node-range",
    ],
    pure: ["console.log", "console.debug", "console.info"],
    plugins: [
      shimOptionalDependenciesPlugin,
      stubOoxmlWorkerHostsPlugin,
      dropExcalidrawCdnFontFallbackPlugin,
    ],
    alias: {
      "@shared": path.join(ROOT, "src/shared"),
      "@webview": path.join(ROOT, "src/webview"),
      "@excalidraw/excalidraw/dist/prod/index.css": path.join(
        ROOT,
        "node_modules/@excalidraw/excalidraw/dist/prod/index.css",
      ),
      "@excalidraw/excalidraw/index.css": path.join(
        ROOT,
        "node_modules/@excalidraw/excalidraw/dist/prod/index.css",
      ),
      "frappe-gantt/dist/frappe-gantt.css": path.join(
        ROOT,
        "node_modules/frappe-gantt/dist/frappe-gantt.css",
      ),
    },
  };
  const result = await esbuild.build(buildOptions);
  return result.metafile;
}

async function auditExtension() {
  const buildOptions = {
    entryPoints: ["src/extension.ts"],
    bundle: true,
    outfile: "dist/extension.js",
    absWorkingDir: ROOT,
    write: false,
    metafile: true,
    logLevel: "silent",
    external: ["vscode", "sharp", "@excalidraw/excalidraw"],
    format: "cjs",
    platform: "node",
    sourcemap: false,
    minify: true,
    treeShaking: true,
    pure: ["console.log", "console.debug", "console.info"],
    alias: {
      "@shared": path.join(ROOT, "src/shared"),
      "@core": path.join(ROOT, "src/core"),
      "@editor": path.join(ROOT, "src/editor"),
      "@features": path.join(ROOT, "src/features"),
      "jsonc-parser": require.resolve("jsonc-parser/lib/esm/main.js"),
    },
  };
  const result = await esbuild.build(buildOptions);
  return result.metafile;
}

function packageOf(input) {
  const s = input.replace(/\\/g, "/");
  const idx = s.indexOf("node_modules/");
  if (idx === -1) return null;
  const rest = s.slice(idx + "node_modules/".length);
  if (rest.startsWith("@")) return rest.split("/").slice(0, 2).join("/");
  return rest.split("/")[0];
}

function analyze(metafile, outputKey) {
  const output = metafile.outputs[outputKey];
  if (!output) throw new Error(`missing output ${outputKey}: ${Object.keys(metafile.outputs)}`);
  const entries = Object.entries(output.inputs || {})
    .map(([input, meta]) => ({
      input,
      bytes: meta.bytesInOutput,
      package: packageOf(input),
    }))
    .sort((a, b) => b.bytes - a.bytes);
  const byPackage = new Map();
  const byLayer = new Map();
  for (const entry of entries) {
    const key = entry.package ?? `app:${entry.input.replace(/\\/g, "/").split("/").slice(0, 3).join("/")}`;
    byPackage.set(key, (byPackage.get(key) || 0) + entry.bytes);
    byLayer.set(key, (byLayer.get(key) || 0) + entry.bytes);
  }
  const allImports = [];
  for (const [input, meta] of Object.entries(metafile.inputs || {})) {
    for (const imp of meta.imports || []) {
      if (imp.kind === "dynamic-import" || imp.kind === "require-call") {
        allImports.push({ from: input, to: imp.path, kind: imp.kind, external: !!imp.external });
      }
    }
  }
  return {
    outputBytes: output.bytes,
    inputCount: entries.length,
    allInputs: entries.slice(0, 120),
    topInputs: entries.slice(0, 40),
    topPackages: [...byPackage.entries()]
      .map(([name, bytes]) => ({ name, bytes }))
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 40),
    dynamicOrRequireImports: allImports,
  };
}

function normalizeKey(p) {
  return p.replace(/\\/g, "/");
}

function resolveImport(fromInput, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(normalizeKey(fromInput)), spec));
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
  ];
  return candidates;
}

/**
 * Side-effect imports in src/webview/features/index.ts: bytes in the webview
 * output that become eager only because the barrel imports each feature.
 * `direct` = closure from editor.ts with the barrel's outgoing edges removed;
 * each barrel root is then walked in source order and only bytes not already
 * reachable directly or by an earlier root are attributed to it.
 */
function barrelAnalysis(metafile, outputKey, barrelRel, entryRel) {
  const inputs = Object.fromEntries(
    Object.entries(metafile.inputs || {}).map(([k, v]) => [normalizeKey(k), v]),
  );
  const contributions = metafile.outputs[outputKey].inputs || {};
  const bytesByInput = new Map(
    Object.entries(contributions).map(([k, v]) => [normalizeKey(k), v.bytesInOutput]),
  );
  const targets = (cur) => {
    const meta = inputs[cur];
    if (!meta) return [];
    const out = [];
    for (const imp of meta.imports || []) {
      if (imp.external) continue;
      const direct = normalizeKey(imp.path);
      if (direct in inputs) {
        out.push(direct);
        continue;
      }
      const resolved = resolveImport(cur, imp.path);
      if (!resolved) continue;
      const target = resolved.find((c) => c in inputs);
      if (target) out.push(target);
    }
    return out;
  };
  const walk = (start, skipBarrelEdges) => {
    const seen = new Set();
    const stack = [start];
    while (stack.length) {
      const cur = stack.pop();
      if (seen.has(cur)) continue;
      seen.add(cur);
      if (skipBarrelEdges && cur === barrelRel) continue;
      for (const t of targets(cur)) if (!seen.has(t)) stack.push(t);
    }
    return seen;
  };
  const direct = walk(entryRel, true);
  const barrelSource = fs.readFileSync(path.join(ROOT, barrelRel), "utf8");
  const specs = [...barrelSource.matchAll(/^import\s+["']([^"']+)["'];?/gm)].map((m) => m[1]);
  const inputKeys = new Set(Object.keys(inputs));
  const attributed = new Set(direct);
  const rows = [];
  for (const spec of specs) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(barrelRel), spec));
    const candidates = [`${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}/index.ts`, `${base}/index.tsx`];
    const root = candidates.find((c) => inputKeys.has(c)) || candidates[0];
    const seen = walk(root, false);
    let bytes = 0;
    let modules = 0;
    for (const mod of seen) {
      if (attributed.has(mod)) continue;
      attributed.add(mod);
      if (bytesByInput.has(mod)) {
        bytes += bytesByInput.get(mod);
        modules += 1;
      }
    }
    rows.push({ root, uniqueBytes: bytes, uniqueModules: modules });
  }
  return rows.sort((a, b) => b.uniqueBytes - a.uniqueBytes);
}

(async () => {
  const webview = await auditWebview();
  const extension = await auditExtension();
  const report = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    esbuild: esbuild.version,
    files: {
      webviewJsDist: fs.statSync(path.join(ROOT, "dist/webview.js")).size,
      extensionJsDist: fs.statSync(path.join(ROOT, "dist/extension.js")).size,
      mermaidMinDist: fs.statSync(path.join(ROOT, "dist/mermaid.min.js")).size,
    },
    webview: {
      ...analyze(webview, "dist/webview.js"),
      barrelContributions: barrelAnalysis(
        webview,
        "dist/webview.js",
        "src/webview/features/index.ts",
        "src/webview/editor.ts",
      ),
    },
    extension: analyze(extension, "dist/extension.js"),
  };
  fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        out: OUT,
        webviewBytes: report.webview.outputBytes,
        webviewDist: report.files.webviewJsDist,
        extensionBytes: report.extension.outputBytes,
        extensionDist: report.files.extensionJsDist,
        topWebview: report.webview.topPackages.slice(0, 15),
        topExtension: report.extension.topPackages.slice(0, 15),
        dynamicImports: {
          webview: report.webview.dynamicOrRequireImports.length,
          extension: report.extension.dynamicOrRequireImports.length,
        },
      },
      null,
      2,
    ),
  );
})();
