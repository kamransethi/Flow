/**
 * Lookup helpers over the generated diagram format registry. The generated
 * module is the single source of truth for fenced blocks, file associations,
 * CLI descriptors, card metadata, save/open models and install download pages.
 */

import {
  CLI_DIAGRAM_FORMAT_IDS,
  CLI_DESCRIPTOR_IDS,
  DIAGRAM_AGENT_CAPABILITIES,
  DIAGRAM_CARD_METADATA,
  DIAGRAM_EXPORT_CAPABILITIES,
  DIAGRAM_FENCE_ALIASES,
  DIAGRAM_FILE_EDITOR_VIEW_TYPES,
  DIAGRAM_FORMATS,
  DIAGRAM_NODE_TYPES,
  DIAGRAM_OPEN_ROUTES,
  DIAGRAM_TEXT_FORMAT_IDS,
  DIAGRAM_VIEWER_FORMAT_IDS,
  type CliDiagramFormatId,
  type DiagramFenceAlias,
  type DiagramFormatId,
  type GeneratedCliConfig,
  type GeneratedCliInstall,
  type GeneratedDiagramFormat,
} from "./diagramRegistry.generated";

export type {
  CliDiagramFormatId,
  DiagramFenceAlias,
  DiagramFormatId,
  GeneratedCliConfig,
  GeneratedCliInstall,
  GeneratedDiagramFormat,
};

export type DiagramFormatSpec = GeneratedDiagramFormat;
export type CliDescriptorId = (typeof CLI_DESCRIPTOR_IDS)[number];

const FORMATS: readonly GeneratedDiagramFormat[] = DIAGRAM_FORMATS;

export function isCliDiagramFormatId(
  value: string,
): value is CliDiagramFormatId {
  return (CLI_DIAGRAM_FORMAT_IDS as readonly string[]).includes(value);
}

/** Formats that have a Flow fenced block, preview-first file editor and CLI. */
export function cliDiagramFormats(): readonly GeneratedDiagramFormat[] {
  return FORMATS.filter((format) => format.engine.kind === "cli");
}

export function diagramFormatById(
  id: string,
): GeneratedDiagramFormat | undefined {
  return FORMATS.find((format) => format.id === id);
}

export function diagramFormatLabel(id: string): string {
  return diagramFormatById(id)?.label ?? id;
}

/** Resolve a canonical fence or a legacy alias to its registry row. */
export function diagramFormatByFenceOrAlias(
  fence: string,
): GeneratedDiagramFormat | undefined {
  const lower = fence.toLowerCase();
  const alias = (DIAGRAM_FENCE_ALIASES as Record<string, string>)[lower];
  if (alias) return diagramFormatById(alias);
  return FORMATS.find((format) => format.fence === lower);
}

/** Resolve a registry id, fence or legacy alias to its row. */
export function resolveDiagramFormat(
  value: string,
): GeneratedDiagramFormat | undefined {
  return (
    diagramFormatById(value) ??
    diagramFormatByFenceOrAlias(value) ??
    diagramFormatByLinkedFormat(value)
  );
}

/** Resolve a LinkedContent `format` attr (e.g. "drawing", "openflow"). */
export function diagramFormatByLinkedFormat(
  format: string,
): GeneratedDiagramFormat | undefined {
  return FORMATS.find((row) => row.card.linkedFormat === format);
}

/** Canvas/external rows whose legacy inline fences stay readable only. */
export function isLegacyInlineCanvasFormat(format: string): boolean {
  const row =
    diagramFormatById(format) ??
    diagramFormatByFenceOrAlias(format) ??
    diagramFormatByLinkedFormat(format);
  return Boolean(
    row &&
    (row.interaction === "canvas" || row.interaction === "external") &&
    !row.embed.inline,
  );
}

/** Text-diagram formats that open in the shared workbench and `flow.diagram`. */
export function diagramTextFormats(): readonly GeneratedDiagramFormat[] {
  return FORMATS.filter((format) => format.fileEditor === "flow.diagram");
}

export function isDiagramTextFormatId(value: string): boolean {
  return (DIAGRAM_TEXT_FORMAT_IDS as readonly string[]).includes(value);
}

export function isDiagramViewerFormatId(value: string): boolean {
  return (DIAGRAM_VIEWER_FORMAT_IDS as readonly string[]).includes(value);
}

/** Inline text diagrams whose source pane can apply back into the note. */
export function isDiagramInlineEditableFormat(value: string): boolean {
  const format = diagramFormatById(value);
  return Boolean(
    format &&
    format.interaction === "text" &&
    format.save.inline === "apply-to-note",
  );
}

export function diagramCardMetadata(id: string) {
  return (
    DIAGRAM_CARD_METADATA as Record<
      string,
      {
        label: string;
        icon: string;
        accent: string;
      }
    >
  )[id];
}

export function diagramNodeTypes(): readonly string[] {
  return DIAGRAM_NODE_TYPES;
}

/** TipTap node types for text-diagram rows (the shared split card). */
export function diagramTextNodeTypes(): readonly string[] {
  return FORMATS.filter(
    (format) => format.interaction === "text" && format.card.nodeType,
  ).map((format) => format.card.nodeType as string);
}

/** Linked-content formats whose rendered preview is captured for export. */
export function diagramLinkedPreviewFormats(): readonly string[] {
  return FORMATS.filter(
    (format) => format.card.externalPreview && format.card.linkedFormat,
  ).map((format) => format.card.linkedFormat as string);
}

export function diagramFenceAliases(): Readonly<Record<string, string>> {
  return DIAGRAM_FENCE_ALIASES;
}

export function diagramFileEditorViewTypes(): Readonly<Record<string, string>> {
  return DIAGRAM_FILE_EDITOR_VIEW_TYPES;
}

export function diagramAgentCapabilities(id: string) {
  return (
    DIAGRAM_AGENT_CAPABILITIES as Record<
      string,
      {
        validate: boolean;
        get: boolean;
        syntax: boolean;
      }
    >
  )[id];
}

export function diagramExportCapabilities(id: string): readonly string[] {
  return (
    (DIAGRAM_EXPORT_CAPABILITIES as Record<string, readonly string[]>)[id] ?? []
  );
}

export function diagramOpenRoute(id: string): string | undefined {
  return (DIAGRAM_OPEN_ROUTES as Record<string, string>)[id];
}

function formatForFilePath(
  formats: readonly GeneratedDiagramFormat[],
  filePath: string,
): GeneratedDiagramFormat | undefined {
  const lower = filePath.toLowerCase();
  let best: GeneratedDiagramFormat | undefined;
  let bestLength = 0;
  for (const format of formats) {
    for (const extension of format.extensions) {
      if (
        lower.endsWith(extension.toLowerCase()) &&
        extension.length > bestLength
      ) {
        best = format;
        bestLength = extension.length;
      }
    }
  }
  return best;
}

/** Any registered diagram/drawing file, case-insensitive, longest extension wins. */
export function diagramFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  return formatForFilePath(FORMATS, filePath);
}

/** CLI formats only: the extension match is case-insensitive. */
export function cliDiagramFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  return formatForFilePath(cliDiagramFormats(), filePath);
}

/** Text diagram formats (`flow.diagram`), case-insensitive. */
export function diagramFileEditorFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  return formatForFilePath(diagramTextFormats(), filePath);
}

export function cliInstallForFormat(
  formatId: string,
): GeneratedCliInstall | undefined {
  const format = diagramFormatById(formatId);
  if (!format || !format.cli) return undefined;
  return format.cli.install;
}

export function cliDescriptorConfig(
  descriptorId: string,
): GeneratedCliConfig | undefined {
  for (const format of FORMATS) {
    if (format.cli && format.cli.id === descriptorId) return format.cli;
  }
  return undefined;
}

export function cliDescriptorFormatId(
  descriptorId: string,
): string | undefined {
  for (const format of FORMATS) {
    if (format.cli && format.cli.id === descriptorId) return format.id;
  }
  return undefined;
}
