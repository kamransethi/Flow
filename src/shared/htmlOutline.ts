/**
 * Spec 158: the outline the HTML outline editor shows, sent host → webview as
 * plain JSON. Built by `src/editor/htmlOutlineModel.ts`; field ids are the
 * segment ids the webview sends back in `HTML_OUTLINE_EDIT`.
 */

export interface HtmlOutlineField {
  /** Segment id, document order, 0-based. */
  id: number;
  /** Decoded display text (whitespace collapsed unless `multiline`). */
  text: string;
  /** Inline element(s) the run sits in, e.g. "Emphasis"; absent for plain runs. */
  inline?: string;
  /** Inside `pre`/`textarea`/`listing`: newlines and spaces are kept. */
  multiline: boolean;
}

/** One block element (paragraph, heading, cell…) and its text runs. */
export interface HtmlOutlineBlock {
  label: string;
  fields: HtmlOutlineField[];
}

export type HtmlOutlineGroupKind =
  "document" | "slide" | "section" | "heading" | "page";

export interface HtmlOutlineGroup {
  id: number;
  kind: HtmlOutlineGroupKind;
  title: string;
  /** 0-based slide or section index (the preview reveals it as `#index+1`); -1 if none. */
  anchor: number;
  blocks: HtmlOutlineBlock[];
}

export interface HtmlOutline {
  groups: HtmlOutlineGroup[];
  fieldCount: number;
}

/** One field change; `before` guards against editing an outdated outline. */
export interface HtmlOutlineEdit {
  id: number;
  before: string;
  after: string;
}

/** Above this many fields the panel starts with groups collapsed. */
export const HTML_OUTLINE_COLLAPSE_THRESHOLD = 400;
