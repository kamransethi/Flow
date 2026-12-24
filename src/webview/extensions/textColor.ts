import { Color } from "@tiptap/extension-color";
import { TextStyle } from "@tiptap/extension-text-style";
import { Extension, Mark, isValidCSSStyleValue } from "@tiptap/core";
import { textColorNameForHex } from "../../shared/textColorPalette";

// Extend TextStyle so that it serializes and deserializes the color as a span for markdown export
const extensionConfig = {
  // Tell @tiptap/markdown to look up this handler under the 'colorSpan' token
  // type (produced by the markdownTokenizer below).
  // Without this the registry defaults to the extension's own name ('textStyle')
  // and getHandlerForToken('colorSpan') never finds this handler.
  markdownTokenName: "colorSpan",
  // Registered via markdownTokenizer (not marked.use() on the global `marked`
  // singleton) so it runs on the isolated `new Marked()` instance the editor
  // actually uses (see editorExtensions.ts) — extensions registered on the
  // global singleton are invisible to that instance. This is also what makes
  // <span style="color: ...">...</span> its own marked.js inline token,
  // recursively tokenizing its inner content via h.inlineTokens, so nested
  // markdown (e.g. **bold**) is parsed as markdown instead of falling through
  // to @tiptap/markdown's generic raw-HTML-tag-pairing path, which treats the
  // tag's inner content as opaque raw text and renders it literally.
  markdownTokenizer: {
    name: "colorSpan",
    level: "inline" as const,
    start: (src: string) => src.match(/<span\s+style="color:/i)?.index ?? -1,
    tokenize(src: string, _tokens: any, h: any) {
      const rule = /^<span\s+style="color:\s*([^;">]+)[^>]*>(.*?)<\/span>/i;
      const match = rule.exec(src);
      if (!match) return undefined;
      return {
        type: "colorSpan",
        raw: match[0],
        color: match[1].trim(),
        tokens: h.inlineTokens(match[2]),
      };
    },
  },
  parseMarkdown(token: any, helpers: any) {
    // @tiptap/markdown 3.x API: return { mark, attrs, content } directly.
    return {
      mark: "textStyle",
      attrs: { color: token.color },
      content: helpers.parseInline(token.tokens || []),
    };
  },
  /**
   * Serialize textStyle mark to markdown as an inline HTML span.
   * The TipTap Markdown extension calls this for both opening and closing:
   * it renders a synthetic node, finds the placeholder, and splits around it.
   */
  renderMarkdown(node: any, helpers: any) {
    const color = node.attrs?.color;
    if (color) {
      return `<span style="color: ${color}">${helpers.renderChildren()}</span>`;
    }
    return helpers.renderChildren();
  },
};

// Note: Jest's jest-runtime strips the prototype (including the .extend method)
// from the TextStyle Mark when translating between ESM/CJS for Tiptap packages.
// This runtime fallback correctly instantiates the custom Mark in both prod and test environments.
export const CustomTextStyle = TextStyle.extend
  ? TextStyle.extend(extensionConfig)
  : Mark.create({ ...TextStyle, ...extensionConfig });

/**
 * The `style` (and data attributes) a coloured span renders with. A known hex
 * (the 9 named colours and the 32 legacy Material swatches) paints the
 * theme-aware `--text-color-<name>` token so it adapts to dark; the hex stays
 * first and as the var() fallback so exported HTML without Flow tokens keeps
 * the colour. `data-color` carries the stored value so copy/paste round-trips
 * it. Unknown values render as written. Rendering only: the markdown keeps
 * the stored hex byte for byte (renderMarkdown above).
 */
export function textColorRenderAttrs(
  color: string | null | undefined,
): Record<string, string> {
  if (!color || !isValidCSSStyleValue(color)) return {};
  const name = textColorNameForHex(color);
  if (!name) return { style: `color: ${color}` };
  return {
    style: `color: ${color}; color: var(--text-color-${name}, ${color})`,
    "data-text-color": name,
    "data-color": color,
  };
}

const colorConfig = {
  addGlobalAttributes(this: { options: { types: string[] } }) {
    return [
      {
        types: this.options.types,
        attributes: {
          color: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value =
                element.getAttribute("data-color") ?? element.style.color;
              return value ? value.replace(/['"]+/g, "") : null;
            },
            renderHTML: (attributes: { color?: string | null }) =>
              textColorRenderAttrs(attributes.color),
          },
        },
      },
    ];
  },
};

/** TipTap's Color, rendering known hex values through the named palette. */
const ThemedColor = Color.extend
  ? Color.extend(colorConfig)
  : Extension.create({ ...Color, ...colorConfig });

export { ThemedColor as TextColorMark };

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "textColor",
  build(_ctx) {
    return [CustomTextStyle, ThemedColor];
  },
};
