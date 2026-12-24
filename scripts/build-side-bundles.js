#!/usr/bin/env node

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(process.cwd(), 'dist', 'side-bundles');

async function build() {
  // Mermaid's parser as its own file, loaded only when a chart is checked
  // (spec 166, ADR 0020). Mermaid for Node is ~5 MB; the extension host loads
  // this one copy. DOMPurify has no DOM to work with here, so a stub stands
  // in (parsing never renders).
  await esbuild.build({
    entryPoints: ['src/core/graph/mermaidParseEntry.ts'],
    bundle: true,
    outfile: path.join(OUT_DIR, 'mermaid-parse.js'),
    platform: 'node',
    format: 'cjs',
    minify: true,
    target: 'node20',
    alias: { dompurify: './src/core/graph/mermaidPurifyStub.ts' },
    logLevel: 'error',
  });

  // OpenFlowKit's engine as its own file (spec 168, ADR 0020). The package is
  // ESM and reads its data/ folder through import.meta.url, which a CJS bundle
  // lacks; the shim points it at the bundle (the engine reads data through
  // setDataReader anyway). Icon data is copied beside it as ofk-data/.
  await esbuild.build({
    entryPoints: ['src/core/graph/ofkEngineEntry.ts'],
    bundle: true,
    outfile: path.join(OUT_DIR, 'ofk-engine.js'),
    platform: 'node',
    format: 'cjs',
    minify: true,
    target: 'node20',
    define: { 'import.meta.url': '__ofkImportMetaUrl' },
    banner: {
      js: 'const __ofkImportMetaUrl = require("url").pathToFileURL(__filename).href;',
    },
    logLevel: 'error',
  });
  const dataSrc = path.join(__dirname, '..', 'node_modules', '@openflowkit', 'openflowkit-mcp', 'data');
  const dataDest = path.join(OUT_DIR, 'ofk-data');
  fs.rmSync(dataDest, { recursive: true, force: true });
  fs.cpSync(dataSrc, dataDest, { recursive: true });

  console.log('Side-bundle build complete: dist/side-bundles/');
}

build().catch((err) => {
  console.error('Side-bundle build failed:', err);
  process.exit(1);
});
