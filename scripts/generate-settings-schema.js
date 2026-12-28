#!/usr/bin/env node
/**
 * generate-settings-schema.js
 *
 * Regenerates package.json's `contributes.configuration.properties` block
 * from `src/config/settingsRegistry.ts`'s `SETTINGS_REGISTRY` — the single
 * source of truth for `flow.*` setting metadata (spec 105,
 * webview-architecture-consolidation).
 *
 * `package.json` is what VS Code actually reads at install time, so it must
 * remain a real, static JSON file — this script keeps it in sync with the
 * registry instead of letting the two drift apart by hand-editing both.
 *
 * Run with `npm run generate:settings-schema` after adding/editing an entry
 * in SETTINGS_REGISTRY. `npm run lint:arch`'s `settings-registry-parity`
 * rule fails the build if this hasn't been run (i.e. package.json doesn't
 * match what this script would produce).
 *
 * Pass `--check` to verify without writing (used by the lint rule / CI).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const REGISTRY_FILE = path.join(ROOT, "src/config/settingsRegistry.ts");
const PACKAGE_JSON_FILE = path.join(ROOT, "package.json");
const SECTION = "flow";

/** Extract and parse the `SETTINGS_REGISTRY` array literal out of the TS source. */
function loadRegistry() {
  const source = fs.readFileSync(REGISTRY_FILE, "utf8");
  const marker = "export const SETTINGS_REGISTRY: SettingRegistryEntry[] = [";
  const start = source.indexOf(marker);
  if (start === -1) {
    throw new Error("SETTINGS_REGISTRY not found in settingsRegistry.ts");
  }
  const arrayStart = start + marker.length - 1; // position of the opening '['

  let depth = 0;
  let arrayEnd = -1;
  for (let i = arrayStart; i < source.length; i++) {
    if (source[i] === "[") depth++;
    else if (source[i] === "]") {
      depth--;
      if (depth === 0) {
        arrayEnd = i;
        break;
      }
    }
  }
  if (arrayEnd === -1) {
    throw new Error("Could not find end of SETTINGS_REGISTRY array literal");
  }

  const arrayLiteral = source.slice(arrayStart, arrayEnd + 1);
  // Resolve spread imports (`...SHEET_SETTINGS`) from other config modules.
  const spreadNames = [...arrayLiteral.matchAll(/\.\.\.(\w+)/g)].map((m) => m[1]);
  const spreadBindings = spreadNames
    .map((name) => {
      const importRe = new RegExp(
        `import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*["'](\\./[^"']+)["']`,
      );
      const match = importRe.exec(source);
      if (!match) return "";
      const importPath = match[1];
      const target = path.join(
        ROOT,
        "src/config",
        importPath.endsWith(".ts") ? importPath : `${importPath}.ts`,
      );
      if (!fs.existsSync(target)) return "";
      const targetSource = fs.readFileSync(target, "utf8");
      const marker = `export const ${name}`;
      const start = targetSource.indexOf(marker);
      if (start === -1) return "";
      const equals = targetSource.indexOf("=", start);
      if (equals === -1) return "";
      const bracket = targetSource.indexOf("[", equals);
      if (bracket === -1) return "";
      let depth = 0;
      let end = -1;
      for (let i = bracket; i < targetSource.length; i++) {
        if (targetSource[i] === "[") depth++;
        else if (targetSource[i] === "]") {
          depth--;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
      if (end === -1) return "";
      return `const ${name} = ${targetSource.slice(bracket, end + 1)};`;
    })
    .filter(Boolean)
    .join("\n");
  // The entries are plain object literals (string/number/boolean/array
  // values only — no TS-specific syntax), so this evaluates as valid JS.
  // eslint-disable-next-line no-new-func
  return new Function(`${spreadBindings}\nreturn (${arrayLiteral});`)();
}

/** Build one package.json configuration-schema property from a registry entry. */
function buildSchemaProperty(entry) {
  const schema = { type: entry.type };
  if (entry.enum) schema.enum = entry.enum;
  if (entry.enumDescriptions) schema.enumDescriptions = entry.enumDescriptions;
  if (entry.items) schema.items = entry.items;
  schema.default = entry.default;
  if (entry.minimum !== undefined) schema.minimum = entry.minimum;
  if (entry.maximum !== undefined) schema.maximum = entry.maximum;
  if (entry.description) schema.description = entry.description;
  if (entry.markdownDescription)
    schema.markdownDescription = entry.markdownDescription;
  if (entry.deprecationMessage)
    schema.deprecationMessage = entry.deprecationMessage;
  if (entry.order !== undefined) schema.order = entry.order;
  if (entry.scope) schema.scope = entry.scope;
  if (entry.editPresentation) schema.editPresentation = entry.editPresentation;
  return schema;
}

function buildProperties(registry) {
  const properties = {};
  for (const entry of registry) {
    properties[`${SECTION}.${entry.key}`] = buildSchemaProperty(entry);
  }
  return properties;
}

function main() {
  const checkOnly = process.argv.includes("--check");

  const registry = loadRegistry();
  const generatedProperties = buildProperties(registry);

  const pkgRaw = fs.readFileSync(PACKAGE_JSON_FILE, "utf8");
  const pkg = JSON.parse(pkgRaw);
  const currentProperties = pkg.contributes.configuration.properties;

  const upToDate =
    JSON.stringify(currentProperties) === JSON.stringify(generatedProperties);

  if (checkOnly) {
    if (!upToDate) {
      console.error(
        "package.json's contributes.configuration.properties is out of date.\n" +
          "Run `npm run generate:settings-schema` after editing SETTINGS_REGISTRY.",
      );
      process.exit(1);
    }
    console.log("package.json configuration schema matches SETTINGS_REGISTRY.");
    return;
  }

  if (upToDate) {
    console.log("package.json configuration schema already up to date.");
    return;
  }

  pkg.contributes.configuration.properties = generatedProperties;
  fs.writeFileSync(PACKAGE_JSON_FILE, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(
    `Regenerated ${Object.keys(generatedProperties).length} setting(s) in package.json from SETTINGS_REGISTRY.`,
  );
}

main();
