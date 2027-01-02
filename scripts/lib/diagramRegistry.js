"use strict";

const fs = require("fs");
const path = require("path");

const ENGINE_KINDS = new Set(["bundled", "side-bundle", "cli", "external-app"]);
const INTERACTIONS = new Set(["text", "canvas", "modeler", "external"]);
const SAVE_INLINE = new Set(["apply-to-note", "save-file", null]);
const SAVE_EXTERNAL = new Set(["save-file", null]);
const EXPORT_FORMATS = new Set(["svg", "png"]);

function fail(message) {
  throw new Error(`diagramFormats.json: ${message}`);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.length > 0;
}

function validate(registry) {
  if (!registry || typeof registry !== "object") fail("root must be an object");
  if (registry.version !== 2) fail("version must be 2");
  if (!Array.isArray(registry.formats) || registry.formats.length === 0)
    fail("formats must be a non-empty array");

  const ids = new Set();
  const fences = new Set();
  const aliases = new Set();
  const extensions = new Set();
  const cliIds = new Set();

  for (const format of registry.formats) {
    if (typeof format.id !== "string" || !/^[a-z0-9-]+$/.test(format.id))
      fail(`invalid format id ${JSON.stringify(format.id)}`);
    if (ids.has(format.id)) fail(`duplicate format id "${format.id}"`);
    ids.add(format.id);

    for (const key of ["label", "icon", "accent", "docs"]) {
      if (!isNonEmptyString(format[key])) fail(`${format.id}: missing ${key}`);
    }

    if (!Array.isArray(format.aliases))
      fail(`${format.id}: aliases must be an array`);
    for (const alias of format.aliases) {
      if (typeof alias !== "string" || !/^[a-z0-9-]+$/.test(alias))
        fail(`${format.id}: invalid alias ${JSON.stringify(alias)}`);
      if (alias === format.id)
        fail(`${format.id}: alias "${alias}" duplicates the id`);
      if (aliases.has(alias)) fail(`duplicate alias "${alias}"`);
      aliases.add(alias);
    }

    if (format.fence !== null) {
      if (typeof format.fence !== "string" || !format.fence)
        fail(`${format.id}: missing fence`);
      if (fences.has(format.fence)) fail(`duplicate fence "${format.fence}"`);
      fences.add(format.fence);
    }

    if (!Array.isArray(format.extensions))
      fail(`${format.id}: extensions must be an array`);
    for (const ext of format.extensions) {
      if (typeof ext !== "string" || !ext.startsWith("."))
        fail(`${format.id}: invalid extension "${ext}"`);
      if (extensions.has(ext)) fail(`duplicate extension "${ext}"`);
      extensions.add(ext);
    }

    const engine = format.engine;
    if (!engine || typeof engine !== "object")
      fail(`${format.id}: missing engine`);
    if (!ENGINE_KINDS.has(engine.kind))
      fail(`${format.id}: invalid engine.kind "${engine.kind}"`);
    for (const key of ["adapter", "bundle", "hostTwin"]) {
      if (engine[key] !== null && !isNonEmptyString(engine[key]))
        fail(`${format.id}: engine.${key} must be a non-empty string or null`);
    }
    if (
      (engine.kind === "bundled" || engine.kind === "side-bundle") &&
      !engine.adapter
    )
      fail(`${format.id}: engine.kind "${engine.kind}" needs an adapter`);
    if (engine.kind === "cli" && engine.adapter !== null)
      fail(`${format.id}: CLI rows must not declare an adapter`);
    if (
      engine.kind === "external-app" &&
      (engine.adapter !== null ||
        engine.bundle !== null ||
        engine.hostTwin !== null)
    )
      fail(
        `${format.id}: external-app rows must not declare adapter/bundle/hostTwin`,
      );

    if (!INTERACTIONS.has(format.interaction))
      fail(`${format.id}: invalid interaction "${format.interaction}"`);

    const embed = format.embed;
    if (
      !embed ||
      typeof embed.inline !== "boolean" ||
      typeof embed.external !== "boolean"
    )
      fail(`${format.id}: embed.inline and embed.external must be boolean`);

    if (format.fileEditor !== null && !isNonEmptyString(format.fileEditor))
      fail(`${format.id}: fileEditor must be a non-empty string or null`);

    const viewer = format.viewer;
    if (
      !viewer ||
      typeof viewer.open !== "boolean" ||
      typeof viewer.sourcePane !== "boolean" ||
      typeof viewer.minimap !== "boolean"
    )
      fail(`${format.id}: viewer flags must be boolean`);

    const save = format.save;
    if (
      !save ||
      !SAVE_INLINE.has(save.inline) ||
      !SAVE_EXTERNAL.has(save.external)
    )
      fail(`${format.id}: invalid save model`);

    if (
      !Array.isArray(format.export) ||
      format.export.some((item) => !EXPORT_FORMATS.has(item))
    )
      fail(`${format.id}: export must be an array of svg/png`);

    const agent = format.agent;
    if (
      !agent ||
      typeof agent.validate !== "boolean" ||
      typeof agent.get !== "boolean" ||
      typeof agent.syntax !== "boolean"
    )
      fail(`${format.id}: agent flags must be boolean`);

    const card = format.card;
    if (!card || typeof card !== "object")
      fail(`${format.id}: missing card block`);
    if (card.nodeType !== null && !isNonEmptyString(card.nodeType))
      fail(`${format.id}: card.nodeType must be a non-empty string or null`);
    if (card.linkedFormat !== null && !isNonEmptyString(card.linkedFormat))
      fail(
        `${format.id}: card.linkedFormat must be a non-empty string or null`,
      );
    if (card.output !== "svg" && card.output !== "png")
      fail(`${format.id}: card.output must be svg or png`);
    if (
      card.previewSvgSelector !== null &&
      !isNonEmptyString(card.previewSvgSelector)
    )
      fail(
        `${format.id}: card.previewSvgSelector must be a non-empty string or null`,
      );
    if (typeof card.externalPreview !== "boolean")
      fail(`${format.id}: card.externalPreview must be boolean`);

    validateInteraction(format);

    if (format.cli !== undefined) validateCli(format, cliIds);
    if (format.modeler !== undefined) validateModeler(format);
    if (format.interaction === "modeler" && format.modeler === undefined)
      fail(`${format.id}: modeler rows need a modeler block`);
    if (format.engine.kind === "cli" && format.cli === undefined)
      fail(`${format.id}: engine.kind "cli" needs a cli descriptor`);
  }
}

function validateInteraction(format) {
  const { id, interaction, embed, viewer, save, fileEditor } = format;
  if (interaction === "text") {
    if (fileEditor !== "flow.diagram")
      fail(`${id}: text rows must use fileEditor "flow.diagram"`);
    if (!viewer.open || !viewer.sourcePane || !viewer.minimap)
      fail(`${id}: text rows need viewer.open/sourcePane/minimap`);
    if (!embed.inline || !embed.external)
      fail(`${id}: text rows must support inline and external embeds`);
    if (save.inline !== "apply-to-note" || save.external !== "save-file")
      fail(`${id}: text rows save inline apply-to-note and external save-file`);
  } else if (interaction === "canvas") {
    if (!isNonEmptyString(fileEditor))
      fail(`${id}: canvas rows need a fileEditor view type`);
    if (viewer.open || viewer.sourcePane || viewer.minimap)
      fail(`${id}: canvas rows must not open the source viewer`);
    if (embed.inline) fail(`${id}: canvas rows are external-only`);
    if (!embed.external) fail(`${id}: canvas rows must support external files`);
    if (save.inline !== null || save.external !== "save-file")
      fail(`${id}: canvas rows save external files only`);
  } else if (interaction === "modeler") {
    if (!isNonEmptyString(fileEditor))
      fail(`${id}: modeler rows need a fileEditor view type`);
    if (viewer.open || viewer.sourcePane || viewer.minimap)
      fail(`${id}: modeler rows must not open the source viewer`);
    if (!embed.inline || !embed.external)
      fail(`${id}: modeler rows must support inline and external embeds`);
    if (save.inline !== "apply-to-note" || save.external !== "save-file")
      fail(
        `${id}: modeler rows save inline apply-to-note and external save-file`,
      );
  } else if (interaction === "external") {
    if (fileEditor !== null)
      fail(`${id}: external rows must have fileEditor null`);
    if (viewer.open || viewer.sourcePane || viewer.minimap)
      fail(`${id}: external rows must not open the source viewer`);
    if (embed.inline) fail(`${id}: external rows are external-only`);
    if (!embed.external)
      fail(`${id}: external rows must support external files`);
    if (save.inline !== null || save.external !== null)
      fail(`${id}: external rows have no Flow save path`);
  }
  if (format.fence === null && embed.inline)
    fail(`${id}: inline embeds need a fence`);
}

function validateCli(format, cliIds) {
  const cli = format.cli;
  if (!cli || typeof cli !== "object")
    fail(`${format.id}: cli must be an object`);
  if (!isNonEmptyString(cli.id)) fail(`${format.id}: cli.id required`);
  if (cliIds.has(cli.id)) fail(`duplicate CLI id "${cli.id}"`);
  cliIds.add(cli.id);
  for (const key of ["commandCandidates", "versionArgs", "renderArgs"]) {
    if (!Array.isArray(cli[key]) || cli[key].some((v) => typeof v !== "string"))
      fail(`${format.id}: cli.${key} must be an array of strings`);
  }
  if (!cli.commandCandidates.length)
    fail(`${format.id}: cli.commandCandidates must not be empty`);
  if (
    typeof cli.inputExtension !== "string" ||
    !cli.inputExtension.startsWith(".")
  )
    fail(`${format.id}: cli.inputExtension invalid`);
  if (
    typeof cli.outputExtension !== "string" ||
    !cli.outputExtension.startsWith(".")
  )
    fail(`${format.id}: cli.outputExtension invalid`);
  if (!Number.isInteger(cli.timeoutMs) || cli.timeoutMs <= 0)
    fail(`${format.id}: cli.timeoutMs must be a positive integer`);
  if (!cli.renderArgs.some((a) => a.includes("{input}")))
    fail(`${format.id}: cli.renderArgs must use {input}`);
  if (!cli.renderArgs.some((a) => a.includes("{output}")))
    fail(`${format.id}: cli.renderArgs must use {output}`);
  if (cli.install !== undefined) {
    const install = cli.install;
    if (
      !install ||
      typeof install.docsUrl !== "string" ||
      !install.docsUrl.startsWith("https://")
    )
      fail(`${format.id}: cli.install.docsUrl must be https`);
    if (install.hint !== undefined && !isNonEmptyString(install.hint))
      fail(`${format.id}: cli.install.hint must be a non-empty string`);
  }
}

function validateModeler(format) {
  const m = format.modeler;
  if (!m || typeof m !== "object")
    fail(`${format.id}: modeler must be an object`);
  for (const key of [
    "engine",
    "bundle",
    "initGlobal",
    "titleLabel",
    "viewType",
    "panelViewType",
  ]) {
    if (!isNonEmptyString(m[key]))
      fail(`${format.id}: modeler.${key} must be a non-empty string`);
  }
  // null is the documented explicit absence: no off-screen SVG preview
  // codec (Forms render live in the embed card, spec 198 FR-008).
  if (m.previewCodec !== null && !isNonEmptyString(m.previewCodec))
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

function renderGeneratedTs(registry) {
  const formats = registry.formats;
  const cliFenceIds = formats
    .filter((f) => f.engine.kind === "cli")
    .map((f) => f.id);
  const cliDescriptorIds = formats.filter((f) => f.cli).map((f) => f.cli.id);
  const validateKinds = formats
    .filter((f) => f.agent.validate)
    .map((f) => f.id);
  const textIds = formats
    .filter((f) => f.interaction === "text")
    .map((f) => f.id);
  const viewerIds = formats.filter((f) => f.viewer.open).map((f) => f.id);
  const nodeTypes = [
    ...new Set(
      formats.flatMap((f) => (f.card.nodeType ? [f.card.nodeType] : [])),
    ),
  ];
  const aliasMap = Object.fromEntries(
    formats.flatMap((f) => f.aliases.map((alias) => [alias, f.id])),
  );
  const cardMeta = Object.fromEntries(
    formats.map((f) => [
      f.id,
      { label: f.label, icon: f.icon, accent: f.accent },
    ]),
  );
  const fileEditorViewTypes = Object.fromEntries(
    formats.flatMap((f) =>
      f.fileEditor ? f.extensions.map((ext) => [ext, f.fileEditor]) : [],
    ),
  );
  const agentCaps = Object.fromEntries(formats.map((f) => [f.id, f.agent]));
  const exportCaps = Object.fromEntries(formats.map((f) => [f.id, f.export]));
  const openRoutes = Object.fromEntries(
    formats.map((f) => [f.id, f.interaction]),
  );
  const body = JSON.stringify(
    formats.map(({ docs: _docs, ...rest }) => rest),
    null,
    2,
  );
  return `/**
 * Generated by scripts/generate-diagram-registry.js from
 * src/shared/diagramFormats.json. Do not edit by hand; run
 * \`npm run generate:diagram-registry\`.
 */

export type GeneratedDiagramEngineKind =
  | "bundled"
  | "side-bundle"
  | "cli"
  | "external-app";

export type GeneratedDiagramInteraction =
  | "text"
  | "canvas"
  | "modeler"
  | "external";

export interface GeneratedDiagramEngine {
  kind: GeneratedDiagramEngineKind;
  adapter: string | null;
  bundle: string | null;
  hostTwin: string | null;
}

export interface GeneratedDiagramEmbed {
  inline: boolean;
  external: boolean;
}

export interface GeneratedDiagramViewer {
  open: boolean;
  sourcePane: boolean;
  minimap: boolean;
}

export interface GeneratedDiagramSave {
  inline: "apply-to-note" | "save-file" | null;
  external: "save-file" | null;
}

export interface GeneratedDiagramAgent {
  validate: boolean;
  get: boolean;
  syntax: boolean;
}

export interface GeneratedDiagramCard {
  nodeType: string | null;
  linkedFormat: string | null;
  output: "svg" | "png";
  previewSvgSelector: string | null;
  externalPreview: boolean;
}

export interface GeneratedCliInstall {
  docsUrl: string;
  hint?: string;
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
  aliases: readonly string[];
  fence: string | null;
  extensions: readonly string[];
  icon: string;
  accent: string;
  engine: GeneratedDiagramEngine;
  interaction: GeneratedDiagramInteraction;
  embed: GeneratedDiagramEmbed;
  fileEditor: string | null;
  viewer: GeneratedDiagramViewer;
  save: GeneratedDiagramSave;
  export: readonly ("svg" | "png")[];
  agent: GeneratedDiagramAgent;
  card: GeneratedDiagramCard;
  modeler?: GeneratedModelerConfig;
  cli?: GeneratedCliConfig;
}

export const DIAGRAM_FORMATS = ${body} as const satisfies readonly GeneratedDiagramFormat[];

export type DiagramFormatId = (typeof DIAGRAM_FORMATS)[number]["id"];
export type CliDiagramFormatId = Extract<
  (typeof DIAGRAM_FORMATS)[number],
  { engine: { kind: "cli" } }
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

export const DIAGRAM_TEXT_FORMAT_IDS = [
${textIds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;

export const DIAGRAM_VIEWER_FORMAT_IDS = [
${viewerIds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;

export const DIAGRAM_NODE_TYPES = [
${nodeTypes.map((id) => `  ${JSON.stringify(id)},`).join("\n")}
] as const;

export const DIAGRAM_FENCE_ALIASES = ${JSON.stringify(aliasMap, null, 2)} as const;

export type DiagramFenceAlias = keyof typeof DIAGRAM_FENCE_ALIASES;
export type DiagramEmbedType = DiagramFormatId | DiagramFenceAlias;

export const DIAGRAM_CARD_METADATA = ${JSON.stringify(cardMeta, null, 2)} as const;

export const DIAGRAM_FILE_EDITOR_VIEW_TYPES = ${JSON.stringify(fileEditorViewTypes, null, 2)} as const;

export const DIAGRAM_AGENT_CAPABILITIES = ${JSON.stringify(agentCaps, null, 2)} as const;

export const DIAGRAM_EXPORT_CAPABILITIES = ${JSON.stringify(exportCaps, null, 2)} as const;

export const DIAGRAM_OPEN_ROUTES = ${JSON.stringify(openRoutes, null, 2)} as const;
`;
}

function diagramCustomEditors(registry) {
  const formats = registry.formats;
  const textExtensions = formats
    .filter((f) => f.fileEditor === "flow.diagram")
    .flatMap((f) => f.extensions);
  const selectors = (exts) =>
    exts.map((ext) => ({ filenamePattern: `*${ext}` }));
  const entry = (viewType, displayName, exts, priority = "default") => ({
    viewType,
    displayName,
    selector: selectors(exts),
    priority,
  });
  const rows = formats.filter((f) => f.fileEditor);
  const byViewType = new Map();
  for (const format of rows) {
    if (format.fileEditor === "flow.diagram") continue;
    byViewType.set(
      format.fileEditor,
      entry(
        format.fileEditor,
        `%customEditor.${format.fileEditor.replace("flow.", "")}.displayName%`,
        format.extensions,
      ),
    );
  }
  const entries = [
    entry("flow.diagram", "%customEditor.diagram.displayName%", textExtensions),
  ];
  for (const viewType of [
    "flow.cliDiagram",
    "flow.ofk",
    "flow.drawing",
    "flow.openflowCanvas",
    "flow.bpmn",
    "flow.dmn",
    "flow.form",
  ]) {
    if (viewType === "flow.cliDiagram") {
      entries.push(
        entry(
          "flow.cliDiagram",
          "%customEditor.cliDiagram.displayName%",
          textExtensions,
          "option",
        ),
      );
      continue;
    }
    if (viewType === "flow.ofk") {
      const ofk = formats.find((f) => f.id === "ofk");
      if (ofk)
        entries.push(
          entry(
            "flow.ofk",
            "%customEditor.ofk.displayName%",
            ofk.extensions,
            "option",
          ),
        );
      continue;
    }
    const generated = byViewType.get(viewType);
    if (generated) entries.push(generated);
  }
  return entries;
}

function applyPackageContribution(pkg, registry) {
  const managed = diagramCustomEditors(registry);
  const managedViewTypes = new Set(managed.map((entry) => entry.viewType));
  const current = Array.isArray(pkg.contributes?.customEditors)
    ? pkg.contributes.customEditors
    : [];
  const others = current.filter(
    (entry) => !managedViewTypes.has(entry.viewType),
  );
  const openflowIndex = others.findIndex(
    (e) => e.viewType === "flow.openflowCanvas",
  );
  const next =
    openflowIndex >= 0
      ? [
          ...others.slice(0, openflowIndex),
          ...managed,
          ...others.slice(openflowIndex),
        ]
      : [...others, ...managed];

  const activation = Array.isArray(pkg.activationEvents)
    ? [...pkg.activationEvents]
    : [];
  for (const viewType of managedViewTypes) {
    const event = `onCustomEditor:${viewType}`;
    if (!activation.includes(event)) activation.push(event);
  }

  const associations = {
    ...(pkg.contributes?.configurationDefaults?.[
      "workbench.editorAssociations"
    ] ?? {}),
  };
  const addAssociation = (pattern, value = "default") => {
    if (!(pattern in associations)) associations[pattern] = value;
  };
  const textExtensions = registry.formats
    .filter((f) => f.fileEditor === "flow.diagram")
    .flatMap((f) => f.extensions);
  if (textExtensions.length) {
    const names = textExtensions.map((ext) => ext.replace(/^\./, ""));
    addAssociation(
      `{git,gitlens,git-show}:/**/*.{${names.join(",")}}`,
      "default",
    );
  }
  for (const format of registry.formats) {
    if (format.fileEditor === "flow.diagram") continue;
    for (const ext of format.extensions) {
      if (ext.endsWith(".json")) {
        addAssociation(`{git,gitlens,git-show}:/**/*${ext}`, "default");
      } else {
        addAssociation(
          `{git,gitlens,git-show}:/**/*.{${ext.replace(/^\./, "")}}`,
          "default",
        );
      }
    }
  }

  return {
    ...pkg,
    activationEvents: activation,
    contributes: {
      ...pkg.contributes,
      customEditors: next,
      configurationDefaults: {
        ...(pkg.contributes?.configurationDefaults ?? {}),
        "workbench.editorAssociations": associations,
      },
    },
  };
}

function applyNls(nls) {
  const next = { ...nls };
  if (!next["customEditor.diagram.displayName"]) {
    next["customEditor.diagram.displayName"] = "Flow Diagram Editor";
  }
  return next;
}

function docsRow(format) {
  const parts = [];
  if (format.extensions.length) {
    parts.push(format.extensions.map((ext) => `\`${ext}\``).join(", "));
  }
  const legacyFences = [];
  if (format.fence) legacyFences.push(format.fence);
  for (const alias of format.aliases) legacyFences.push(alias);
  if (legacyFences.length) {
    const label = format.embed.inline ? "fences" : "legacy fences";
    parts.push(
      `${legacyFences.map((fence) => `\`${fence}\``).join("/")} ${label}`,
    );
  }
  return `| **${format.label}** | ${parts.join(", ")} | ${format.docs} |`;
}

function applyDocsTable(docs, registry) {
  const lines = docs.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === "## Formats");
  if (start < 0) return docs;
  let headerIndex = -1;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].startsWith("| Format |")) {
      headerIndex = i;
      break;
    }
    if (lines[i].startsWith("## ")) break;
  }
  if (headerIndex < 0) return docs;
  let end = headerIndex + 2;
  while (end < lines.length && lines[end].startsWith("|")) end += 1;
  const table = [
    lines[headerIndex],
    lines[headerIndex + 1],
    ...registry.formats.map(docsRow),
  ];
  return [...lines.slice(0, headerIndex), ...table, ...lines.slice(end)].join(
    "\n",
  );
}

const LEGACY_SYMBOLS = [
  "DiagramViewerKind",
  "EDITABLE_KINDS",
  "KINDS",
  "diagramFileEditorFormats",
];

const ROUTER_SCAN_FILES = [
  "src/editor/diagramViewerPanel.ts",
  "src/editor/handlers/diagramViewerHandler.ts",
  "src/webview/diagram-viewer-panel/renderSource.ts",
  "src/webview/extensions/contentRenderers/rendererCard.ts",
  "src/webview/core/extensionEventBus.ts",
];

function walkFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function scanLegacySymbols(root, registry) {
  const problems = [];
  const src = path.join(root, "src");
  const files = walkFiles(src);
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, "/");
    const content = fs.readFileSync(file, "utf8");
    for (const symbol of LEGACY_SYMBOLS) {
      if (symbol === "KINDS") {
        if (!ROUTER_SCAN_FILES.includes(rel)) continue;
        if (new RegExp(`\\b${symbol}\\b`).test(content)) {
          problems.push(`${rel}: legacy symbol ${symbol} is still present`);
        }
        continue;
      }
      if (new RegExp(`\\b${symbol}\\b`).test(content)) {
        problems.push(`${rel}: legacy symbol ${symbol} is still present`);
      }
    }
  }
  const formatIds = registry.formats.flatMap((f) => [f.id, ...f.aliases]);
  const idPattern = formatIds
    .map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const branchRe = new RegExp(
    `(?:\\b(?:kind|format|formatId|id|type)\\s*(?:===|!==)\\s*["'](${idPattern})["']|\\bcase\\s*["'](${idPattern})["']\\s*:)`,
  );
  for (const rel of ROUTER_SCAN_FILES) {
    const file = path.join(root, rel);
    if (!fs.existsSync(file)) continue;
    const content = fs.readFileSync(file, "utf8");
    const match = content.match(branchRe);
    if (match) {
      problems.push(
        `${rel}: per-format router branch on "${match[1] ?? match[2]}" (derive from the registry instead)`,
      );
    }
  }
  return problems;
}

module.exports = {
  applyDocsTable,
  applyNls,
  applyPackageContribution,
  renderGeneratedTs,
  scanLegacySymbols,
  validate,
};
