/**
 * Lookup helpers over the generated diagram format registry. The generated
 * module is the single source of truth for fenced blocks, file associations,
 * CLI descriptors and install download pages.
 */

import {
  CLI_DIAGRAM_FORMAT_IDS,
  CLI_DESCRIPTOR_IDS,
  DIAGRAM_FORMATS,
  type CliDiagramFormatId,
  type GeneratedCliConfig,
  type GeneratedCliInstall,
  type GeneratedDiagramFormat,
} from "./diagramRegistry.generated";

export type {
  CliDiagramFormatId,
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
  return FORMATS.filter((format) => format.kind === "cli");
}

export function diagramFormatById(
  id: string,
): GeneratedDiagramFormat | undefined {
  return FORMATS.find((format) => format.id === id);
}

export function diagramFormatLabel(id: string): string {
  return diagramFormatById(id)?.label ?? id;
}

/**
 * Formats that open in the preview-first diagram file editor
 * (`flow.cliDiagram`): the registry CLI diagrams (D2, Graphviz DOT) plus
 * Mermaid, whose `.mmd` files render in the webview from the bundled
 * runtime instead of a CLI (spec 253). Keep in step with
 * `applyCliCustomEditor` in scripts/generate-diagram-registry.js, which
 * writes the matching package.json custom-editor selectors.
 */
export function diagramFileEditorFormats(): readonly GeneratedDiagramFormat[] {
  return FORMATS.filter(
    (format) => format.kind === "cli" || format.id === "mermaid",
  );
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

/** CLI formats only: the extension match is case-insensitive. */
export function cliDiagramFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  return formatForFilePath(cliDiagramFormats(), filePath);
}

/** File-editor formats (CLI diagrams + Mermaid `.mmd`), case-insensitive. */
export function diagramFileEditorFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  return formatForFilePath(diagramFileEditorFormats(), filePath);
}

export function cliInstallForFormat(
  formatId: string,
): GeneratedCliInstall | undefined {
  const format = diagramFormatById(formatId);
  if (!format || format.kind !== "cli" || !format.cli) return undefined;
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
