/**
 * Reuse one ProseMirror schema per `MarkdownManager` when parsing inline HTML.
 *
 * `@tiptap/markdown` 3.32–3.33 `parseHTMLToken` calls `generateJSON(html,
 * extensions)`, which resolves every extension and builds a new `Schema` for
 * each HTML token. A requirements doc with ~1,500 `<br>` table cells spent
 * 12 s of its open (4x CPU throttle) rebuilding the schema. This patch keeps
 * the upstream method's branches and swaps only the schema lookup; drop it
 * when TipTap caches the schema itself.
 */

import {
  elementFromString,
  getSchema,
  type AnyExtension,
  type JSONContent,
} from "@tiptap/core";
import { DOMParser as PMDOMParser, type Schema } from "@tiptap/pm/model";

type HtmlToken = { text?: string; raw?: string; block?: boolean };
type ParseResult = JSONContent | JSONContent[] | null;

interface HtmlTokenHost {
  baseExtensions: AnyExtension[];
  isUnrecognizedHtml(html: string): boolean;
  htmlAsLiteralText(html: string, block: boolean): ParseResult;
  toInlineContent(content: JSONContent[]): JSONContent[];
  parseHTMLToken(token: HtmlToken): ParseResult;
}

const INSTALLED = Symbol("flowHtmlTokenSchemaCache");
const cache = new WeakMap<
  object,
  { extensions: AnyExtension[]; schema: Schema; parser: PMDOMParser }
>();

function entryFor(host: HtmlTokenHost) {
  const hit = cache.get(host);
  // `baseExtensions` is replaced, not mutated, when the manager re-registers.
  if (hit && hit.extensions === host.baseExtensions) return hit;
  const schema = getSchema(host.baseExtensions);
  const entry = {
    extensions: host.baseExtensions,
    schema,
    parser: PMDOMParser.fromSchema(schema),
  };
  cache.set(host, entry);
  return entry;
}

/** The schema the patched `parseHTMLToken` uses for this manager (tests). */
export function cachedHtmlTokenSchema(manager: object): Schema {
  return entryFor(manager as HtmlTokenHost).schema;
}

/** Whether this manager has parsed HTML through the cache yet (tests). */
export function hasCachedHtmlTokenSchema(manager: object): boolean {
  return cache.has(manager);
}

/** Patch `MarkdownManager.prototype.parseHTMLToken` once. */
export function installHtmlTokenSchemaCache(
  prototype: object | undefined,
): void {
  if (!prototype) return;
  const host = prototype as HtmlTokenHost & { [INSTALLED]?: boolean };
  if (host[INSTALLED] || typeof host.parseHTMLToken !== "function") return;
  host[INSTALLED] = true;

  host.parseHTMLToken = function (
    this: HtmlTokenHost,
    token: HtmlToken,
  ): ParseResult {
    const html = token.text || token.raw || "";
    if (!html.trim()) return null;
    const block = !!token.block;
    if (this.isUnrecognizedHtml(html))
      return this.htmlAsLiteralText(html, block);
    if (
      typeof window === "undefined" ||
      typeof window.DOMParser === "undefined"
    ) {
      return this.htmlAsLiteralText(html, block);
    }
    try {
      const { parser } = entryFor(this);
      const parsed = parser
        .parse(elementFromString(html))
        .toJSON() as JSONContent;
      if (parsed.type === "doc" && parsed.content) {
        if (block) return parsed.content;
        const inline = this.toInlineContent(parsed.content);
        return inline.length > 0 ? inline : null;
      }
      return parsed;
    } catch (error) {
      throw new Error(`Failed to parse HTML in markdown: ${String(error)}`, {
        cause: error,
      });
    }
  };
}
