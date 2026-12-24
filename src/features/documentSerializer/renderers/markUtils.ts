/**
 * markUtils.ts — mark-dispatch table for the HTML renderer.
 */

import type { MarkSpec } from "../types";
import { isSafeCssColor } from "../../../shared/cssColor";

/**
 * Escape text for HTML element content. 4-entity — `'` is left unescaped
 * since none of this renderer's output places text inside single-quoted
 * attributes.
 */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Apply ProseMirror marks to already-escaped text for HTML output (DOCX + PDF path).
 *
 * @param text   HTML-escaped text content — call your escapeHtml() before passing.
 * @param marks  ProseMirror mark specs from the walker.
 * @param escape The caller's escapeHtml function, used for mark attrs (href, color).
 */
export function applyMarksHtml(
  text: string,
  marks: MarkSpec[],
  escape: (s: string) => string,
): string {
  let result = text;
  for (const mark of marks) {
    switch (mark.type) {
      case "bold":
        result = `<strong>${result}</strong>`;
        break;
      case "italic":
        result = `<em>${result}</em>`;
        break;
      case "underline":
        result = `<u>${result}</u>`;
        break;
      case "strike":
        result = `<s>${result}</s>`;
        break;
      case "code":
        result = `<code>${result}</code>`;
        break;
      case "link": {
        const href = (mark.attrs?.href as string | undefined) ?? "#";
        result = `<a href="${escape(href)}">${result}</a>`;
        break;
      }
      case "textStyle": {
        const color = mark.attrs?.color as string | undefined;
        result =
          color && isSafeCssColor(color)
            ? `<span style="color: ${escape(color)}">${result}</span>`
            : result;
        break;
      }
      case "highlight": {
        // Use an inline style span instead of <mark> — @turbodocx/html-to-docx
        // does not map <mark> to any OOXML run property, so the background colour
        // would be silently dropped in DOCX output. An inline background-color
        // style on a <span> produces the correct w:shd fill in the OOXML.
        // Chrome (PDF path) renders both forms identically.
        const color = mark.attrs?.color as string | undefined;
        const bg = color && isSafeCssColor(color) ? escape(color) : "#ffeb3b";
        result = `<span style="background-color:${bg};color:#1a1a1a">${result}</span>`;
        break;
      }
    }
  }
  return result;
}
