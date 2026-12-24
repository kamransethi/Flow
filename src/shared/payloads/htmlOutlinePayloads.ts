/** Payloads of the HTML outline editor messages (spec 158, ADR 0014). */
import type { HtmlOutline, HtmlOutlineEdit } from "../htmlOutline";
import type { HtmlOutlinePrefKey, HtmlOutlinePrefs } from "../htmlOutlinePrefs";

/** Host → panel: the outline of document `version`. */
export interface HtmlOutlineLoadPayload {
  version: number;
  fileName: string;
  outline: HtmlOutline;
  /** Instrumented page for the preview; omitted when only text changed. */
  previewHtml?: string;
  /** Why the last edit was not applied, shown in the panel. */
  notice?: string;
  /** The file has changes that are not saved. */
  dirty?: boolean;
  /** Remembered toggles (spec 163); the panel reads them on its first load. */
  prefs?: HtmlOutlinePrefs;
}

/** Panel → host: field edits made against the outline of document `version`. */
export interface HtmlOutlineEditPayload {
  version: number;
  edits: HtmlOutlineEdit[];
  /** Save the file once `edits` are written (Save button; `edits` may be empty). */
  save?: boolean;
}

/** Panel → host: one remembered toggle changed (spec 163). */
export interface HtmlOutlinePrefPayload {
  key: HtmlOutlinePrefKey;
  value: boolean;
}

/** Panel → host: full screen on or off (spec 163). */
export interface HtmlOutlineFullScreen {
  on: boolean;
}
