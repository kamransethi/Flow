#!/usr/bin/env node
/**
 * generate-diagram-registry.js
 *
 * Regenerates the typed diagram registry module, package.json's diagram
 * custom-editor contributions, package.nls.json's generic editor label and
 * the docs format table from src/shared/diagramFormats.json.
 *
 *   npm run generate:diagram-registry
 *   npm run lint:diagram-registry   (--check)
 */
"use strict";

const fs = require("fs");
const path = require("path");
const prettier = require("prettier");
const {
  applyDocsTable,
  applyNls,
  applyPackageContribution,
  renderGeneratedTs,
  scanLegacySymbols,
  validate,
} = require("./lib/diagramRegistry");

const ROOT = path.resolve(__dirname, "..");
const SOURCE_FILE = path.join(ROOT, "src/shared/diagramFormats.json");
const GENERATED_FILE = path.join(
  ROOT,
  "src/shared/diagramRegistry.generated.ts",
);
const PACKAGE_FILE = path.join(ROOT, "package.json");
const NLS_FILE = path.join(ROOT, "package.nls.json");
const DOCS_FILE = path.join(ROOT, "docs/site/03.diagrams/01.diagrams.md");

async function formatGeneratedTs(source) {
  const config = await prettier.resolveConfig(GENERATED_FILE);
  return prettier.format(source, { ...config, parser: "typescript" });
}

async function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes("--check");
  const sourceArgIndex = argv.indexOf("--source");
  const packageArgIndex = argv.indexOf("--package");
  const sourceFile =
    sourceArgIndex >= 0 ? path.resolve(argv[sourceArgIndex + 1]) : SOURCE_FILE;
  const packageFile =
    packageArgIndex >= 0
      ? path.resolve(argv[packageArgIndex + 1])
      : PACKAGE_FILE;

  const registry = JSON.parse(fs.readFileSync(sourceFile, "utf8"));
  validate(registry);
  const generatedTs = await formatGeneratedTs(renderGeneratedTs(registry));
  const generatedNow = fs.existsSync(GENERATED_FILE)
    ? fs.readFileSync(GENERATED_FILE, "utf8")
    : "";
  const pkgRaw = fs.readFileSync(packageFile, "utf8");
  const pkgOut = `${JSON.stringify(
    applyPackageContribution(JSON.parse(pkgRaw), registry),
    null,
    2,
  )}\n`;
  const nlsRaw = fs.existsSync(NLS_FILE)
    ? fs.readFileSync(NLS_FILE, "utf8")
    : "{}\n";
  const nlsOut = `${JSON.stringify(applyNls(JSON.parse(nlsRaw)), null, 2)}\n`;
  const docsRaw = fs.existsSync(DOCS_FILE)
    ? fs.readFileSync(DOCS_FILE, "utf8")
    : "";
  const docsOut = applyDocsTable(docsRaw, registry);
  const scanProblems = scanLegacySymbols(ROOT, registry);

  if (checkOnly) {
    const stale = [];
    if (generatedTs !== generatedNow)
      stale.push("src/shared/diagramRegistry.generated.ts");
    if (pkgOut !== pkgRaw) stale.push("package.json diagram contributions");
    if (nlsOut !== nlsRaw) stale.push("package.nls.json diagram labels");
    if (docsOut !== docsRaw) stale.push("docs/site/03.diagrams/01.diagrams.md");
    if (stale.length) {
      console.error(
        `Diagram registry output is stale: ${stale.join(", ")}. Run npm run generate:diagram-registry.`,
      );
      process.exit(1);
    }
    if (scanProblems.length) {
      console.error(scanProblems.join("\n"));
      process.exit(1);
    }
    console.log("Diagram registry generated output is up to date.");
    return;
  }

  if (generatedTs !== generatedNow) {
    fs.writeFileSync(GENERATED_FILE, generatedTs);
    console.log("Wrote src/shared/diagramRegistry.generated.ts.");
  }
  if (pkgOut !== pkgRaw) {
    fs.writeFileSync(packageFile, pkgOut);
    console.log("Updated package.json diagram contributions.");
  }
  if (nlsOut !== nlsRaw) {
    fs.writeFileSync(NLS_FILE, nlsOut);
    console.log("Updated package.nls.json diagram labels.");
  }
  if (docsOut !== docsRaw) {
    fs.writeFileSync(DOCS_FILE, docsOut);
    console.log("Updated docs/site/03.diagrams/01.diagrams.md.");
  }
  if (scanProblems.length) {
    console.error(scanProblems.join("\n"));
    process.exit(1);
  }
  if (
    generatedTs === generatedNow &&
    pkgOut === pkgRaw &&
    nlsOut === nlsRaw &&
    docsOut === docsRaw
  ) {
    console.log("Diagram registry already up to date.");
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

module.exports = {
  applyDocsTable,
  applyNls,
  applyPackageContribution,
  renderGeneratedTs,
  scanLegacySymbols,
  validate,
};
