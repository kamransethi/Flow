/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import * as path from "path";
import { parseWikilinkInner } from "../../shared/wikilinkSyntax";
import { diagramFormatForFilePath } from "../../shared/diagramFormats";
import { DIAGRAM_FILE_EDITOR_VIEW_TYPES } from "../../shared/diagramRegistry.generated";

/** Extensions for non-note files that appear as attachment nodes in the graph (Foam-aligned). */
export const GRAPH_ATTACHMENT_EXTENSIONS = [
  ".pdf",
  ".txt",
  ".csv",
  ".tsv",
  ".rtf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".pptm",
  ".pages",
  ".numbers",
  ".mp3",
  ".mp4",
  ".webm",
  ".wav",
  ".m4a",
  ".avi",
  ".mov",
] as const;

export const GRAPH_IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
] as const;

/**
 * File types indexed as graph resources beyond markdown (for wikilink graph DB).
 * Binary ones (.xlsx) are stat-only nodes, never read (isBinaryGraphPath).
 */
export const WIKILINK_GRAPH_RESOURCE_EXTENSIONS = [
  ...GRAPH_ATTACHMENT_EXTENSIONS,
  ...GRAPH_IMAGE_EXTENSIONS,
].filter((ext, index, all) => all.indexOf(ext) === index);

/** File types whose text is stored for full-text search when it is on (spec 172 B1). */
export const FULL_TEXT_EXTENSIONS = [
  ".md",
  ".markdown",
  ".csv",
  ".txt",
] as const;

/**
 * Binary file types: they become name-only graph nodes and are never read
 * (reading .xlsx as UTF-8 stored zip bytes as search text, spec 172 B1).
 */
export const BINARY_GRAPH_EXTENSIONS = [
  ".pdf",
  ".rtf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".pptm",
  ".pages",
  ".numbers",
  ".mp3",
  ".mp4",
  ".webm",
  ".wav",
  ".m4a",
  ".avi",
  ".mov",
] as const;

export function getPathExtensionLower(filePath: string): string {
  return path.extname(filePath).toLowerCase();
}

export function isGraphAttachmentPath(filePath: string): boolean {
  return GRAPH_ATTACHMENT_EXTENSIONS.includes(
    getPathExtensionLower(
      filePath,
    ) as (typeof GRAPH_ATTACHMENT_EXTENSIONS)[number],
  );
}

export function isFullTextPath(filePath: string): boolean {
  return (FULL_TEXT_EXTENSIONS as readonly string[]).includes(
    getPathExtensionLower(filePath),
  );
}

export function isBinaryGraphPath(filePath: string): boolean {
  return (BINARY_GRAPH_EXTENSIONS as readonly string[]).includes(
    getPathExtensionLower(filePath),
  );
}

export function isGraphImagePath(filePath: string): boolean {
  return GRAPH_IMAGE_EXTENSIONS.includes(
    getPathExtensionLower(filePath) as (typeof GRAPH_IMAGE_EXTENSIONS)[number],
  );
}

export function isGraphLinkableResourcePath(filePath: string): boolean {
  return isGraphAttachmentPath(filePath) || isGraphImagePath(filePath);
}

/**
 * The custom editor that opens each file type from the graph (spec 125, P-08).
 * Diagram entries come from the generated registry; the rest match
 * `contributes.customEditors` in package.json. Extensions not listed open in
 * VS Code's default editor.
 */
const NON_DIAGRAM_EDITOR_VIEW_TYPES: Readonly<Record<string, string>> = {
  ".md": "flow.editor",
  ".markdown": "flow.editor",
  ".pdf": "flow.pdf",
  ".docx": "flow.office",
  ".pptx": "flow.office",
  ".xlsx": "flow.spreadsheet",
  ".csv": "flow.spreadsheet",
  ".tsv": "flow.spreadsheet",
  ".html": "flow.htmlOutline",
  ".htm": "flow.htmlOutline",
};

export const GRAPH_EDITOR_VIEW_TYPES: Readonly<Record<string, string>> = {
  ...NON_DIAGRAM_EDITOR_VIEW_TYPES,
  ...DIAGRAM_FILE_EDITOR_VIEW_TYPES,
};

/** The custom editor view type for a graph node's file, or null for the default editor. */
export function graphEditorViewTypeFor(filePath: string): string | null {
  const diagram = diagramFormatForFilePath(filePath);
  if (diagram?.fileEditor) return diagram.fileEditor;
  return GRAPH_EDITOR_VIEW_TYPES[getPathExtensionLower(filePath)] ?? null;
}

/**
 * Normalize a wikilink target for storage and resolution: the target as
 * written, lowercased, without alias, `#heading` or a `.md` extension.
 * Folder paths are kept (`docs/a/readme`) so the shared resolver
 * (src/shared/noteResolution.ts) can honour a path-qualified link.
 */
export function normalizeWikiLinkTarget(rawTarget: string): string | null {
  const parts = parseWikilinkInner(rawTarget);
  let clean = parts.target.trim();
  if (!clean) return null;

  clean = clean.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\//, "");
  const lower = clean.toLowerCase();

  if (isGraphAttachmentPath(lower) || isGraphImagePath(lower)) {
    return lower;
  }

  return lower.replace(/\.(md|markdown)$/, "").trim() || null;
}
