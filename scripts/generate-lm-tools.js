#!/usr/bin/env node
/**
 * generate-lm-tools.js
 *
 * Regenerates package.json's `contributes.languageModelTools` from the shared
 * tool catalog in `src/shared/toolCatalog.ts` (spec 176): LM display metadata,
 * descriptions and JSON Schema input schemas derived with zod's
 * `z.toJSONSchema`. Only `contributes.languageModelTools` is replaced; the rest
 * of package.json keeps its existing content and formatting.
 *
 * Run `npm run generate:lm-tools` after changing the catalog. Pass `--check` to
 * verify without writing (`npm run lint:lm-tools`, part of `lint:all`). Pass
 * `--package <path>` to check or repair another package.json (tests).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const CATALOG_FILE = path.join(ROOT, "src/shared/toolCatalog.ts");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const MAX_SAFE_INTEGER = Number.MAX_SAFE_INTEGER;

/** Load the catalog through esbuild, leaving zod shared with this process. */
function loadCatalog() {
  const esbuild = require("esbuild");
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [CATALOG_FILE],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    external: ["zod"],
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
  return module.exports.TOOL_CATALOG;
}

const KEY_ORDER = [
  "type",
  "enum",
  "items",
  "minLength",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "description",
];

/**
 * Remove generator-only noise from zod's JSON Schema so package.json keeps the
 * plain draft-07 shape VS Code reads today: no `$schema`, no
 * `additionalProperties: false`, and no safe-integer bounds that `z.int()`
 * adds. `z.toJSONSchema` still derives everything else from the zod schema.
 */
function cleanSchema(schema) {
  if (Array.isArray(schema)) return schema.map(cleanSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  const push = (key) => {
    if (!(key in schema)) return;
    const value = schema[key];
    if (key === "$schema" || key === "additionalProperties") return;
    if (key === "minimum" && value === -MAX_SAFE_INTEGER) return;
    if (key === "maximum" && value === MAX_SAFE_INTEGER) return;
    if (key === "properties") {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, sub]) => [name, cleanSchema(sub)]),
      );
    } else if (key === "items") {
      out[key] = cleanSchema(value);
    } else {
      out[key] = value;
    }
  };
  for (const key of KEY_ORDER) push(key);
  for (const key of Object.keys(schema)) push(key);
  return out;
}

/** Build the `contributes.languageModelTools` array from a catalog. */
function buildLanguageModelTools(catalog) {
  const { z } = require("zod");
  return catalog.map((tool) => ({
    name: tool.name,
    toolReferenceName: tool.toolReferenceName,
    displayName: tool.displayName,
    modelDescription: tool.modelDescription,
    canBeReferencedInPrompt: true,
    icon: tool.icon,
    inputSchema: cleanSchema(
      z.toJSONSchema(z.object(tool.inputSchema), {
        io: "input",
        target: "draft-07",
      }),
    ),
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
  const generated = buildLanguageModelTools(loadCatalog());

  const pkgRaw = fs.readFileSync(packageFile, "utf8");
  const next = applyLanguageModelTools(JSON.parse(pkgRaw), generated);
  const pkgOut = `${JSON.stringify(next, null, 2)}\n`;

  if (checkOnly) {
    if (pkgOut !== pkgRaw) {
      console.error(
        "package.json's contributes.languageModelTools is out of date.\n" +
          "Run `npm run generate:lm-tools` after editing src/shared/toolCatalog.ts.",
      );
      process.exit(1);
    }
    console.log(
      "package.json languageModelTools match src/shared/toolCatalog.ts.",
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
  cleanSchema,
  loadCatalog,
};
