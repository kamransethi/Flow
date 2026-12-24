/**
 * Link title and hover-preview replies (LINK_PREVIEW, MARKDOWN_LINK_TITLE,
 * WIKILINK_TITLE). A link with a `#fragment` that matches a heading in the
 * target note gets a "Doc title › Section" label and a preview of only that
 * section (spec 149).
 */

export interface LinkPreviewPayload {
  identifier: string;
  /** Governs the broken-link action: wikilinks offer "Create page",
   * markdown links (an arbitrary file path) offer "Fix". */
  linkType: "wikilink" | "markdown";
  excerpt: string | null;
  broken: boolean;
  /** Takes priority over the note-index title; for a resolved section it is
   * "Doc title › Parent › Section". */
  title?: string;
  /** The link's `#fragment` matched no heading: the excerpt is the top of
   * the note instead of the section. */
  sectionMissing?: boolean;
  /** The graph is still loading (spec 172): render neutral, not broken. */
  pending?: boolean;
  /** Full transclusion content (only for embed requests). */
  embedMarkdown?: string | null;
  /** What the embed points at, for rendering images/files vs notes. */
  targetKind?: "note" | "image" | "pdf" | "file";
  /** Webview-safe URI for an embedded image/file. */
  mediaUri?: string;
  references?: {
    total: number;
    sources: Array<{ path: string; title: string }>;
  };
}

export interface MarkdownLinkTitlePayload {
  path: string;
  title: string;
  broken: boolean;
}

/** Inline label for a wikilink with a `#heading` ("Doc title › Section"). */
export interface WikilinkTitlePayload {
  identifier: string;
  title: string;
  broken: boolean;
  /** The graph is still loading (spec 172): render neutral, ask again on
   * the next NOTE_INDEX. */
  pending?: boolean;
}
