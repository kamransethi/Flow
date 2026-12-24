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

/** CLI formats only: the extension match is case-insensitive. */
export function cliDiagramFormatForFilePath(
  filePath: string,
): GeneratedDiagramFormat | undefined {
  const lower = filePath.toLowerCase();
  let best: GeneratedDiagramFormat | undefined;
  let bestLength = 0;
  for (const format of cliDiagramFormats()) {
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
