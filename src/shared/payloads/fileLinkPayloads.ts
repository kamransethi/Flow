/**
 * Payloads for linking a file into the document: a file dropped from the
 * Explorer, or a path pasted from "Copy Path" / "Copy Relative Path".
 */

/** Proximity groups of the file link picker, in display order (spec 173). */
export const FILE_LINK_GROUPS = [
  "recent",
  "attachments",
  "linked",
  "nearby",
  "workspace",
] as const;
export type FileLinkGroup = (typeof FILE_LINK_GROUPS)[number];

export const FILE_LINK_GROUP_LABELS: Record<FileLinkGroup, string> = {
  recent: "Recent",
  attachments: "Attachments",
  linked: "Linked",
  nearby: "Nearby",
  workspace: "Workspace",
};

/** Visible text and accessible name of the "already linked" marker. */
export const LINKED_MARKER_TEXT = "linked";
export const LINKED_MARKER_LABEL = "Already linked";

export type FileLinkSearchMode = "fileLink" | "image";

export interface SearchFilesPayload {
  query: string;
  requestId: number;
  /** "image" returns image files only. Default "fileLink". */
  mode?: FileLinkSearchMode;
}

/** One picker row. `path` is relative to the current document. */
export interface FileLinkCandidate {
  filename: string;
  path: string;
  /** Set for the empty-query list only; typed results are one flat list. */
  group?: FileLinkGroup;
  /** The current document already links to this file. */
  linked?: boolean;
}

export interface FileSearchResultsPayload {
  results: FileLinkCandidate[];
  requestId: number;
  error?: string;
}

/** A row was picked (or an Explorer file dropped); `path` is document-relative. */
export interface RecordFileLinkPickPayload {
  path: string;
}

export interface HandleFileLinkDropPayload {
  sourcePath: string;
  fileName?: string;
  insertPosition?: number;
}

/**
 * Resolve a file path dropped from VS Code's own Explorer (or other
 * internal tree/list views) onto a `FileSearchPicker` into a
 * document-relative link, without inserting it — the response is used
 * exactly like a clicked search result. Distinct from
 * `HANDLE_FILE_LINK_DROP`, which is the whole-editor drop target that
 * inserts immediately at a drop position.
 */
export interface ResolveDroppedFilePayload {
  sourcePath: string;
  fileName: string;
  requestId: number;
}

export interface DroppedFileResolvedPayload {
  filename: string;
  path: string;
  suggestedText: string;
  requestId: number;
}

export interface InsertFileLinkPayload {
  relativePath: string;
  text: string;
  insertPosition?: number;
}

/**
 * Resolve pasted "Copy Path" / "Copy Relative Path" text into
 * document-relative links. The reply is `PASTED_PATHS_RESOLVED`.
 */
export interface ResolvePastedPathsPayload {
  requestId: string;
  paths: string[];
}

/** One entry per requested path; `null` when it is not a linkable file. */
export interface PastedPathsResolvedPayload {
  requestId: string;
  links: Array<{ relativePath: string; text: string } | null>;
}
