"use strict";
// Vite config for the airgapped OpenFlowKit canvas (spec 174 D3-D6). Nothing from upstream is copied: every change is
// a resolve rule (module swap or wrap) or a transform applied while building.
const path = require("path");
const { pathToFileURL } = require("url");

const ORIGINAL = "?ofk-original";
const HERE = __dirname;
const WRAP_PREFIX = "\0ofk-wrap:";

/** Whole-module swaps: upstream file (relative to src, no extension) -> our file. */
const SWAPS = {
  index: "adapter/entry.tsx",
  App: "adapter/OfkApp.tsx",
  "services/storage/v2/v2Repository": "stubs/hostRepository.ts",
  "opencanvas/presentation/v2/useV2AgentBridge": "stubs/agentBridge.ts",
};

/** Wraps: the module keeps its exports, the listed ones come from stubs/noEgress.ts instead. [module key in noEgress, names] */
const WRAPS = {
  "services/usage/usage": [
    "usage",
    [
      "startUsage",
      "track",
      "trackOnce",
      "flushUsage",
      "setUsageSwitch",
      "usageAllowed",
      "usageSwitchOn",
    ],
  ],
  "services/feedback/feedbackClient": ["feedbackClient", ["sendFeedback"]],
  "services/feedback/feedbackSession": [
    "feedbackSession",
    ["startFeedbackSession"],
  ],
  "services/share/shareClient": [
    "shareClient",
    ["createShareLink", "loadSharedDocument", "deleteShare"],
  ],
  "services/share/turnstile": ["turnstile", ["getTurnstileToken"]],
  "services/ai/provider": ["aiProvider", ["createProvider", "listModels"]],
  "services/ai/providerWire": ["aiWire", ["send", "probe"]],
  "opencanvas/presentation/v2/homeStars": ["homeStars", ["useGitHubStars"]],
};

const stripExt = (file) => file.replace(/\.(tsx?|jsx?)$/, "");
// Rollup ids use forward slashes even on Windows; normalize every path compared with one.
const toPosix = (file) => file.split("\\").join("/");

function makeConfig({ src, outDir, version }) {
  const srcDir = toPosix(path.join(src, "src"));
  const here = toPosix(HERE);
  const keyOf = (id) => {
    const clean = toPosix(id.split("?")[0]);
    return clean.startsWith(srcDir + "/")
      ? stripExt(clean.slice(srcDir.length + 1))
      : null;
  };
  const noEgress = toPosix(path.join(HERE, "stubs/noEgress.ts"));

  const airgap = {
    name: "ofk-airgap",
    enforce: "pre",
    async resolveId(source, importer, options) {
      // The original behind a swap or wrap, asked for by our own files.
      if (source.endsWith(ORIGINAL)) {
        const base = await this.resolve(
          source.slice(0, -ORIGINAL.length),
          importer,
          { ...options, skipSelf: true },
        );
        return base ? `${base.id}${ORIGINAL}` : null;
      }
      // Our files live outside upstream's root: give their bare imports upstream's node_modules.
      const ours =
        importer && importer.startsWith(here) && !importer.startsWith("\0");
      if (ours && /^[a-z@]/.test(source) && !source.startsWith("@/")) {
        const found = await this.resolve(
          source,
          path.join(srcDir, "index.tsx"),
          { ...options, skipSelf: true },
        );
        if (found) return found;
      }
      if (source.startsWith("\0") || importer?.startsWith(WRAP_PREFIX))
        return null;
      const resolved = await this.resolve(source, importer, {
        ...options,
        skipSelf: true,
      });
      if (!resolved || resolved.id.includes(ORIGINAL)) return resolved;
      const key = keyOf(resolved.id);
      if (key === null || (importer && importer.startsWith(here)))
        return resolved;
      if (SWAPS[key]) return toPosix(path.join(HERE, SWAPS[key]));
      if (WRAPS[key]) return `${WRAP_PREFIX}${key}`;
      if (key === "opencanvas/presentation/v2/V2Feedback")
        return `${WRAP_PREFIX}${key}`;
      if (key === "opencanvas/presentation/v2/V2Workspace")
        return `${WRAP_PREFIX}${key}`;
      return resolved;
    },
    load(id) {
      if (!id.startsWith(WRAP_PREFIX)) return null;
      const key = id.slice(WRAP_PREFIX.length);
      const stem = toPosix(path.join(srcDir, key));
      const fs = require("fs");
      const file = [`${stem}.ts`, `${stem}.tsx`].find((candidate) =>
        fs.existsSync(candidate),
      );
      const orig = JSON.stringify(`${file}${ORIGINAL}`);
      const lines = [
        `export * from ${orig};`,
        `import * as __o from ${orig};`,
        `import * as __n from ${JSON.stringify(noEgress)};`,
      ];
      if (WRAPS[key])
        for (const name of WRAPS[key][1])
          lines.push(`export const ${name} = __n.${WRAPS[key][0]}.${name};`);
      if (key.endsWith("V2Feedback"))
        lines.push(
          "export const V2FeedbackDialog = __n.emptyComponent;",
          "export const V2FeedbackPrompt = __n.emptyComponent;",
        );
      if (key.endsWith("V2Workspace"))
        lines.push(
          "export const V2ShareBar = __n.withoutShare(__o.V2ShareBar);",
        );
      return lines.join("\n");
    },
    transform(code, id) {
      // Root-absolute font path (also used by the PNG exporter): relative to the page, so it works from a webview URI.
      if (keyOf(id) === "opencanvas/infrastructure/export/raster") {
        return code.replace(
          "'/fonts/inter/inter-400-700-latin.woff2'",
          "new URL('fonts/inter/inter-400-700-latin.woff2', typeof document !== 'undefined' ? document.baseURI : self.location.href).href",
        );
      }
      return null;
    },
    transformIndexHtml(html) {
      // Upstream's page links a manifest and a canonical URL on the public site: neither belongs in a webview.
      return html.replace(/<link rel="(canonical|manifest)"[^>]*>\s*/g, "");
    },
  };

  return { airgap, base: "./", root: src, outDir, version };
}

async function build({ src, outDir, version }) {
  const importFrom = (rel) =>
    import(pathToFileURL(path.join(src, "node_modules", rel)).href);
  const { build: viteBuild } = await importFrom("vite/dist/node/index.js");
  const { default: react } = await importFrom(
    "@vitejs/plugin-react/dist/index.js",
  );
  const { airgap } = makeConfig({ src, outDir, version });
  await viteBuild({
    root: src,
    base: "./",
    configFile: false,
    logLevel: "warn",
    define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
    plugins: [airgap, react()],
    resolve: { alias: { "@": path.join(src, "src") } },
    build: {
      outDir,
      emptyOutDir: true,
      modulePreload: false,
      chunkSizeWarningLimit: 5000,
      sourcemap: false,
    },
  });
}

module.exports = { makeConfig, build, SWAPS, WRAPS };
