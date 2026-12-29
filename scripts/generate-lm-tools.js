#!/usr/bin/env node
/**
 * generate-lm-tools.js
 *
 * Regenerates package.json's `contributes.languageModelTools` from the
 * canonical tool registry in `src/shared/toolRegistry.ts` (spec 247). Only
 * `contributes.languageModelTools` is replaced; the rest of package.json
 * keeps its existing content and formatting.
 *
 * Run `npm run generate:lm-tools` after changing the registry. Pass `--check`
 * to verify without writing (`npm run lint:lm-tools`, part of `lint:all`).
 * Pass `--package <path>` to check or repair another package.json (tests).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REGISTRY_FILE = path.join(ROOT, "src/shared/toolRegistry.ts");
const PACKAGE_FILE = path.join(ROOT, "package.json");

/** Load the registry module through esbuild (pure, no zod or vscode). */
function loadRegistry() {
  const esbuild = require("esbuild");
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [REGISTRY_FILE],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    logLevel: "silent",
  });
  const code = outputFiles[0].text;
  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  new Function("module", "exports", "require", code)(
    module,
    module.exports,
    require,
  );
  return module.exports;
}

/** Build the `contributes.languageModelTools` array from registry capabilities. */
function buildLanguageModelTools(registry, capabilities) {
  const list = capabilities ?? registry.CAPABILITIES;
  return list
    .filter((cap) => cap.lm)
    .map((cap) => ({
      name: registry.toolNameOf(cap.stem),
      toolReferenceName: registry.referenceNameOf(cap.stem),
      displayName: cap.lmDisplayName,
      modelDescription: cap.description,
      canBeReferencedInPrompt: true,
      icon: cap.lmIcon,
      inputSchema: registry.inputSchemaOf(cap),
    }));
}

/** Replace only `contributes.languageModelTools` in a parsed package.json. */
function applyLanguageModelTools(pkg, tools) {
  return {
    ...pkg,
    contributes: { ...pkg.contributes, languageModelTools: tools },
  };
}

function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes("--check");
  const packageArgIndex = argv.indexOf("--package");
  const packageFile =
    packageArgIndex >= 0
      ? path.resolve(argv[packageArgIndex + 1])
      : PACKAGE_FILE;
  const registry = loadRegistry();
  const generated = buildLanguageModelTools(registry);

  const pkgRaw = fs.readFileSync(packageFile, "utf8");
  const next = applyLanguageModelTools(JSON.parse(pkgRaw), generated);
  const pkgOut = `${JSON.stringify(next, null, 2)}\n`;

  if (checkOnly) {
    if (pkgOut !== pkgRaw) {
      console.error(
        "package.json's contributes.languageModelTools is out of date.\n" +
          "Run `npm run generate:lm-tools` after editing src/shared/toolRegistry.ts.",
      );
      process.exit(1);
    }
    console.log(
      "package.json languageModelTools match src/shared/toolRegistry.ts.",
    );
    return;
  }

  if (pkgOut === pkgRaw) {
    console.log("package.json languageModelTools already up to date.");
    return;
  }
  fs.writeFileSync(packageFile, pkgOut);
  console.log(
    `Generated ${generated.length} language model tool(s) in package.json.`,
  );
}

if (require.main === module) main();

module.exports = {
  applyLanguageModelTools,
  buildLanguageModelTools,
  loadRegistry,
};
