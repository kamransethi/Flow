#!/usr/bin/env node
/**
 * generate-command-palette.mjs
 *
 * Regenerates the Command Palette contributions for editor commands from
 * `src/shared/editorCommandMeta.ts` (ADR 0013): every entry whose surfaces
 * include "palette" becomes a `flow.editor.<id>` command in
 * package.json (`contributes.commands` + `menus.commandPalette`) with its title
 * in package.nls.json.
 *
 * An entry with `requires` (ADR 0016) also needs its AI context key, so the
 * command leaves the palette while that provider is Disabled.
 *
 * Only entries with the generated id prefix are touched; hand-written commands
 * and palette `when` entries are kept as they are. No keybindings are
 * generated: in-editor shortcuts belong to the webview, and a VS Code
 * keybinding would shadow the editor's own handling.
 *
 * Run `npm run generate:command-palette` after editing the metadata. Pass
 * `--check` to verify without writing (used by `lint:arch`).
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const META_FILE = path.join(ROOT, "src/shared/editorCommandMeta.ts");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const NLS_FILE = path.join(ROOT, "package.nls.json");

export const COMMAND_PREFIX = "flow.editor.";
export const NLS_PREFIX = "command.editor.";
const CATEGORY = "%category.flow%";
const WHEN = "activeCustomEditorId == flow.editor";
/** Context keys set by src/features/activation/aiContext.ts. */
export const REQUIRES_CONTEXT_KEY = {
  aiText: "flow.aiTextEnabled",
  aiVision: "flow.aiVisionEnabled",
};

/** The palette `when` clause for one metadata entry. */
export function whenFor(meta) {
  if (!meta.requires) return WHEN;
  const key = REQUIRES_CONTEXT_KEY[meta.requires];
  if (!key)
    throw new Error(`Unknown requires "${meta.requires}" on ${meta.id}`);
  return `${WHEN} && ${key}`;
}

function loadMeta() {
  const esbuild = require("esbuild");
  // Bundled, not just transformed: the metadata imports sibling modules in
  // src/shared/ (e.g. productIdentity.ts).
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [META_FILE],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    logLevel: "silent",
  });
  const code = outputFiles[0].text;
  const module = { exports: {} };
  new Function("module", "exports", "require", code)(
    module,
    module.exports,
    require,
  );
  return module.exports.EDITOR_COMMAND_META;
}

const nlsKey = (id) => `${NLS_PREFIX}${id}.title`;

/** The generated slice of package.json and package.nls.json. */
export function buildPaletteContributions(meta) {
  const palette = meta.filter((m) => m.surfaces.includes("palette"));
  return {
    commands: palette.map((m) => ({
      command: `${COMMAND_PREFIX}${m.id}`,
      title: `%${nlsKey(m.id)}%`,
      category: CATEGORY,
    })),
    menus: palette.map((m) => ({
      command: `${COMMAND_PREFIX}${m.id}`,
      when: whenFor(m),
    })),
    nls: Object.fromEntries(palette.map((m) => [nlsKey(m.id), m.label])),
  };
}

const isGenerated = (entry) => entry.command.startsWith(COMMAND_PREFIX);

/** Apply the generated slice to parsed package.json / nls objects. */
export function applyPaletteContributions(pkg, nls, generated) {
  const contributes = pkg.contributes;
  contributes.commands = [
    ...contributes.commands.filter((c) => !isGenerated(c)),
    ...generated.commands,
  ];
  contributes.menus.commandPalette = [
    ...contributes.menus.commandPalette.filter((c) => !isGenerated(c)),
    ...generated.menus,
  ];
  const nextNls = {};
  for (const [key, value] of Object.entries(nls)) {
    if (!key.startsWith(NLS_PREFIX)) nextNls[key] = value;
  }
  return { pkg, nls: { ...nextNls, ...generated.nls } };
}

function main() {
  const checkOnly = process.argv.includes("--check");
  const generated = buildPaletteContributions(loadMeta());

  const pkgRaw = fs.readFileSync(PACKAGE_FILE, "utf8");
  const nlsRaw = fs.readFileSync(NLS_FILE, "utf8");
  const next = applyPaletteContributions(
    JSON.parse(pkgRaw),
    JSON.parse(nlsRaw),
    generated,
  );
  const pkgOut = `${JSON.stringify(next.pkg, null, 2)}\n`;
  const nlsOut = `${JSON.stringify(next.nls, null, 2)}\n`;
  const upToDate = pkgOut === pkgRaw && nlsOut === nlsRaw;

  if (checkOnly) {
    if (!upToDate) {
      console.error(
        "Command Palette contributions are out of date.\n" +
          "Run `npm run generate:command-palette` after editing editorCommandMeta.ts.",
      );
      process.exit(1);
    }
    console.log("Command Palette contributions match editorCommandMeta.ts.");
    return;
  }

  if (upToDate) {
    console.log("Command Palette contributions already up to date.");
    return;
  }
  fs.writeFileSync(PACKAGE_FILE, pkgOut);
  fs.writeFileSync(NLS_FILE, nlsOut);
  console.log(
    `Generated ${generated.commands.length} Command Palette command(s).`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
