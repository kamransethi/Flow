/**
 * Link health payloads shared by the host feed (features/flow/linkGuardian/
 * linkHealthDocumentFeed.ts) and the Issues tab's Broken links section
 * (webview/features/brokenLinksSection.ts). See spec 125 / ADR 0017: the
 * section shows this document's slice of the one LinkHealthStore.
 */

type BrokenLinkReasonPayload =
  "unresolved-wikilink" | "missing-file" | "missing-heading" | "legacy-slug";

/** A broken link: its file, heading or note does not exist. */
export interface BrokenLinkEntry {
  /** Workspace-relative source file, `/`-separated. */
  sourcePath: string;
  /** The link target as indexed (markdown href or normalised wikilink name). */
  rawTarget: string;
  /** 1-based line of the link in the source file. */
  lineNumber: number;
  /** The line excerpt around the link. */
  context: string;
  linkType?: "wikilink" | "markdown";
  reason?: BrokenLinkReasonPayload;
}

/** A wikilink whose name matches several notes. */
export interface AmbiguousLinkEntry {
  sourcePath: string;
  rawTarget: string;
  lineNumber: number;
  /** Every note the name matches. */
  candidates: string[];
}

/** Host → editor webview: the link problems of the webview's own document. */
export interface LinkHealthDocumentReportPayload {
  entries: BrokenLinkEntry[];
  ambiguous: AmbiguousLinkEntry[];
  /**
   * Present only when the document is on the Link Guardian ignore list (spec
   * 155): the webview marks no links. `pattern` is the deciding rule's text.
   * Absent, not null, when the document is not ignored.
   */
  ignored?: { pattern: string };
}
