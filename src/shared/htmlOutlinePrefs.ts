/** Spec 163: the HTML outline panel's remembered toggles (VS Code globalState). */

export interface HtmlOutlinePrefs {
  /** Click text on the slide to type there. */
  editOnSlide: boolean;
  /** Outline the editable text on the slide. */
  showEditableHints: boolean;
  /** Show the outline of editable fields, on the right of the preview. */
  showOutline: boolean;
}

export const HTML_OUTLINE_PREF_DEFAULTS: HtmlOutlinePrefs = {
  editOnSlide: true,
  showEditableHints: true,
  showOutline: false,
};

export type HtmlOutlinePrefKey = keyof HtmlOutlinePrefs;

export function isHtmlOutlinePrefKey(key: unknown): key is HtmlOutlinePrefKey {
  return (
    typeof key === "string" &&
    Object.prototype.hasOwnProperty.call(HTML_OUTLINE_PREF_DEFAULTS, key)
  );
}

/** Anything stored that is not a boolean falls back to its default. */
export function sanitizeHtmlOutlinePrefs(raw: unknown): HtmlOutlinePrefs {
  const src = (typeof raw === "object" && raw !== null ? raw : {}) as Record<
    string,
    unknown
  >;
  const out = { ...HTML_OUTLINE_PREF_DEFAULTS };
  for (const key of Object.keys(out) as HtmlOutlinePrefKey[]) {
    const v = src[key];
    if (typeof v === "boolean") out[key] = v;
  }
  return out;
}
