/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { AnyExtension } from "@tiptap/core";

/**
 * How a hard break was written in the source, so a save writes it back the
 * same way (spec 135). Upstream renders every break as two trailing spaces,
 * which the save path then trimmed, so `line\` ⏎ breaks were lost.
 *
 * - `backslash`: `\` + newline (also used for breaks typed in the editor)
 * - `spaces`: two or more trailing spaces + newline
 * - `newline`: a bare newline read as a break because soft breaks are shown
 *   as breaks (`markdown.collapseSoftLineBreaks` off)
 */
export type HardBreakMarker = "backslash" | "spaces" | "newline";

/** The marker a `br` token's raw source encodes, or null when it has none. */
export function hardBreakMarkerFromRaw(raw: unknown): HardBreakMarker | null {
  if (typeof raw !== "string") return null;
  if (/^\\\r?\n/.test(raw)) return "backslash";
  if (/^ {2,}\r?\n/.test(raw)) return "spaces";
  if (/^\r?\n/.test(raw)) return "newline";
  return null;
}

/** Markdown for a hard break. A break with no source marker gets `\` + newline. */
export function renderHardBreakMarkdown(marker: unknown): string {
  if (marker === "spaces") return "  \n";
  if (marker === "newline") return "\n";
  return "\\\n";
}

/** Extend StarterKit's `hardBreak` so it records and writes back its marker. */
export function withHardBreakMarker(extension: AnyExtension): AnyExtension {
  return extension.extend({
    addAttributes(this: { parent?: () => Record<string, unknown> }) {
      return {
        ...this.parent?.(),
        markdownBreak: {
          default: null,
          rendered: false,
          keepOnSplit: false,
        },
      };
    },
    parseMarkdown: (token: { raw?: unknown }) => {
      const marker = hardBreakMarkerFromRaw(token.raw);
      return marker
        ? { type: "hardBreak", attrs: { markdownBreak: marker } }
        : { type: "hardBreak" };
    },
    renderMarkdown: (node: { attrs?: { markdownBreak?: unknown } }) =>
      renderHardBreakMarkdown(node.attrs?.markdownBreak),
  });
}
