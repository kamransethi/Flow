#!/usr/bin/env node
/**
 * generate-diagram-registry.js
 *
 * Regenerates the typed diagram registry module and package.json's
 * custom editor entry from src/shared/diagramFormats.json.
 *
 *   npm run generate:diagram-registry
 *   npm run lint:diagram-registry   (--check)
 */
"use strict";

const fs = require("fs");
const path = require("path");
const prettier = require("prettier");

const ROOT = path.resolve(__dirname, "..");
const SOURCE_FILE = path.join(ROOT, "src/shared/diagramFormats.json");
const GENERATED_FILE = path.join(ROOT, "src/shared/diagramRegistry.generated.ts");
const PACKAGE_FILE = path.join(ROOT, "package.json");
const CLI_VIEW_TYPE = "flow.cliDiagram";

const KINDS = new Set(["webview", "side-bundle", "cli", "external"]);

function fail(message) {
  throw new Error(`diagramFormats.json: ${message}`);
}

function validate(registry) {
  if (!registry || typeof registry !== "object") fail("root must be an object");
  if (registry.version !== 1) fail("version must be 1");
  if (!Array.isArray(registry.formats) || registry.formats.length === 0)
    fail("formats must be a non-empty array");
  const ids = new Set();
  const fences = new Set();
  const extensions = new Set();
  const cliIds = new Set();
  for (const format of registry.formats) {
    if (typeof format.id !== "string" || !/^[a-z0-9-]+$/.test(format.id))
      fail(`invalid format id ${JSON.stringify(format.id)}`);
    if (ids.has(format.id)) fail(`duplicate format id "${format.id}"`);
    ids.add(format.id);
    if (typeof format.label !== "string" || !format.label)
      fail(`${format.id}: missing label`);
    if (!KINDS.has(format.kind)) fail(`${format.id}: invalid kind "${format.kind}"`);
    if (typeof format.fence !== "string" || !format.fence)
      fail(`${format.id}: missing fence`);
    if (fences.has(format.fence)) fail(`duplicate fence "${format.fence}"`);
    fences.add(format.fence);
    if (!Array.isArray(format.extensions))
      fail(`${format.id}: extensions must be an array`);
    for (const ext of format.extensions) {
      if (typeof ext !== "string" || !ext.startsWith("."))
        fail(`${format.id}: invalid extension "${ext}"`);
      if (extensions.has(ext)) fail(`duplicate extension "${ext}"`);
      extensions.add(ext);
    }
    const d = format.descriptor;
    if (!d || d.format !== format.id)
      fail(`${format.id}: descriptor.format must match the row id`);
    for (const key of ["inlineTextCard", "viewer", "externalPreview"]) {
      if (typeof d[key] !== "boolean") fail(`${format.id}: descriptor.${key} must be boolean`);
    }
    if (d.output !== "svg" && d.output !== "png")
      fail(`${format.id}: descriptor.output must be svg or png`);
    if (format.modeler !== undefined) {
      const m = format.modeler;
      if (!m || typeof m !== "object") fail(`${format.id}: modeler must be an object`);
      for (const key of [
        "engine",
        "bundle",
        "initGlobal",
        "titleLabel",
        "viewType",
        "panelViewType",
      ]) {
        if (typeof m[key] !== "string" || !m[key])
          fail(`${format.id}: modeler.${key} must be a non-empty string`);
      }
      // null is the documented explicit absence: no off-screen SVG preview
      // codec (Forms render live in the embed card, spec 198 FR-008).
      if (m.previewCodec !== null && (typeof m.previewCodec !== "string" || !m.previewCodec))
        fail(
          `${format.id}: modeler.previewCodec must be a non-empty string or null`,
        );
      if (!m.bundle.endsWith(".js"))
        fail(`${format.id}: modeler.bundle must be a .js file`);
      if (!m.initGlobal.startsWith("FLOW_"))
        fail(`${format.id}: modeler.initGlobal must start with FLOW_`);
      if (!m.viewType.startsWith("flow."))
        fail(`${format.id}: modeler.viewType must start with flow.`);
    }
    if (format.cli) {
      const cli = format.cli;
      if (typeof cli.id !== "string" || !cli.id) fail(`${format.id}: cli.id required`);
      if (cliIds.has(cli.id)) fail(`duplicate CLI id "${cli.id}"`);
      cliIds.add(cli.id);
      for (const key of ["commandCandidates", "versionArgs", "renderArgs"]) {
        if (!Array.isArray(cli[key]) || cli[key].some((v) => typeof v !== "string"))
          fail(`${format.id}: cli.${key} must be an array of strings`);
      }
      if (!cli.commandCandidates.length)
        fail(`${format.id}: cli.commandCandidates must not be empty`);
      if (typeof cli.inputExtension !== "string" || !cli.inputExtension.startsWith("."))
        fail(`${format.id}: cli.inputExtension invalid`);
      if (typeof cli.outputExtension !== "string" || !cli.outputExtension.startsWith("."))
        fail(`${format.id}: cli.outputExtension invalid`);
      if (!Number.isInteger(cli.timeoutMs) || cli.timeoutMs <= 0)
        fail(`${format.id}: cli.timeoutMs must be a positive integer`);
      if (!cli.renderArgs.some((a) => a.includes("{input}")))
        fail(`${format.id}: cli.renderArgs must use {input}`);
      if (!cli.renderArgs.some((a) => a.includes("{output}")))
        fail(`${format.id}: cli.renderArgs must use {output}`);
      if (cli.install) {
        const install = cli.install;
        if (typeof install.docsUrl !== "string" || !install.docsUrl.startsWith("https://"))
          fail(`${format.id}: cli.install.docsUrl must be https`);
      }
    }
  }
  for (const format of registry.formats) {
    if (format.kind === "cli" && !format.cli)
      fail(`${format.id}: kind "cli" needs a cli descriptor`);
  }
}

function renderGeneratedTs(registry) {
  const formats = registry.formats;
  const cliFenceIds = formats
    .filter((f) => f.kind === "cli")
    .map((f) => f.id);
  const cliDescriptorIds = formats.filter((f) => f.cli).map((f) => f.cli.id);
  const validateKinds = ["mermaid", "excalidraw", "ofk", ...cliFenceIds];
  const body = JSON.stringify(formats, null, 2);
  return `/**
 * Generated by scripts/generate-diagram-registry.js from
 * src/shared/diagramFormats.json. Do not edit by hand; run
 * \`npm run generate:diagram-registry\`.
 */

export type GeneratedDiagramKind = "webview" | "side-bundle" | "cli" | "external";

export interface GeneratedDiagramDescriptor {
  format: string;
  nodeType: string | null;
  linkedFormat: string | null;
  output: "svg" | "png";
  inlineTextCard: boolean;
  viewer: boolean;
  previewSvgSelector: string | null;
  externalPreview: boolean;
}

export interface GeneratedCliInstall {
  docsUrl: string;
}

export interface GeneratedCliConfig {
  id: string;
  commandCandidates: readonly string[];
  versionArgs: readonly string[];
  inputExtension: string;
  outputExtension: string;
  timeoutMs: number;
  renderArgs: readonly string[];
  install?: GeneratedCliInstall;
}

export interface GeneratedModelerConfig {
  engine: string;
  bundle: string;
  initGlobal: string;
  titleLabel: string;
  previewCodec: string | null;
  viewType: string;
  panelViewType: string;
}

export interface GeneratedDiagramFormat {
  id: string;
  label: string;
  kind: GeneratedDiagramKind;
  fence: string;
  extensions: readonly string[];
  descriptor: GeneratedDiagramDescriptor;
  modeler?: GeneratedModelerConfig;
  cli?: GeneratedCliConfig;
}

export const DIAGRAM_FORMATS = ${body} as const satisfies readonly GeneratedDiagramFormat[];

export type DiagramFormatId = (typeof DIAGRAM_FORMATS)[number]["id"];
export type CliDiagramFormatId = Extract<
  (typeof DIAGRAM_FORMATS)[number],
  { kind: "cli" }
>["id"];
export type GeneratedCliDescriptorId = (typeof DIAGRAM_FORMATS)[number] extends infer F
  ? F extends { cli: { id: infer I } }
    ? I
    : never
  : never;

export const DIAGRAM_FORMAT_IDS = [
${formats.map((f) => `  ${JSON.stringify(f.id)},`).join("\n")}
] as const;

export const CLI_DIAGRAM_FORMAT_IDS = [
${cliFenceIds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;

export const CLI_DESCRIPTOR_IDS = [
${cliDescriptorIds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;

export const VALIDATE_DIAGRAM_KIND_IDS = [
${validateKinds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;
`;
}

function applyCliCustomEditor(pkg, registry) {
  const selectors = [];
  for (const format of registry.formats) {
    // Preview-first file editor formats: registry CLI diagrams (D2, DOT)
    // plus Mermaid, which renders in the webview from the bundled runtime
    // (spec 253). Keep in step with diagramFileEditorFormats() in
    // src/shared/diagramFormats.ts.
    if (format.kind !== "cli" && format.id !== "mermaid") continue;
    for (const ext of format.extensions) {
      selectors.push({ filenamePattern: `*${ext}` });
    }
  }
  const current = Array.isArray(pkg.contributes?.customEditors)
    ? pkg.contributes.customEditors
    : [];
  const others = current.filter((entry) => entry.viewType !== CLI_VIEW_TYPE);
  if (selectors.length === 0) {
    return {
      ...pkg,
      contributes: { ...pkg.contributes, customEditors: others },
    };
  }
  const entry = {
    viewType: CLI_VIEW_TYPE,
    displayName: "%customEditor.cliDiagram.displayName%",
    selector: selectors,
    priority: "default",
  };
  const openflowIndex = others.findIndex(
    (e) => e.viewType === "flow.openflowCanvas",
  );
  const next =
    openflowIndex >= 0
      ? [
          ...others.slice(0, openflowIndex),
          entry,
          ...others.slice(openflowIndex),
        ]
      : [...others, entry];
  return {
    ...pkg,
    contributes: { ...pkg.contributes, customEditors: next },
  };
}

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
    packageArgIndex >= 0 ? path.resolve(argv[packageArgIndex + 1]) : PACKAGE_FILE;

  const registry = JSON.parse(fs.readFileSync(sourceFile, "utf8"));
  validate(registry);
  const generatedTs = await formatGeneratedTs(renderGeneratedTs(registry));
  const generatedNow = fs.existsSync(GENERATED_FILE)
    ? fs.readFileSync(GENERATED_FILE, "utf8")
    : "";
  const pkgRaw = fs.readFileSync(packageFile, "utf8");
  const pkgOut = `${JSON.stringify(
    applyCliCustomEditor(JSON.parse(pkgRaw), registry),
    null,
    2,
  )}\n`;

  if (checkOnly) {
    const stale = [];
    if (generatedTs !== generatedNow)
      stale.push("src/shared/diagramRegistry.generated.ts");
    if (pkgOut !== pkgRaw) stale.push("package.json customEditors");
    if (stale.length) {
      console.error(
        `Diagram registry output is stale: ${stale.join(", ")}. Run npm run generate:diagram-registry.`,
      );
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
    console.log("Updated package.json customEditors.");
  }
  if (generatedTs === generatedNow && pkgOut === pkgRaw) {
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
  applyCliCustomEditor,
  renderGeneratedTs,
  validate,
};
