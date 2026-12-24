/**
 * Decodes the small set of HTML/XML entities that show up literally in
 * markdown source (most commonly `&amp;` where an author typed the entity
 * instead of a bare `&`, e.g. content exported from another editor). Titles
 * extracted straight from raw file text (H1 headings for the knowledge
 * graph and for markdown-file-link resolution) never go through a markdown
 * text-node parser, so they'd otherwise show the literal entity instead of
 * the character it represents.
 *
 * Intentionally a small, fixed set rather than a full HTML-entity table —
 * this is for plain document titles, not arbitrary HTML content.
 */
export function decodeHtmlEntities(text: string): string {
  if (!text) return text;
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) =>
      String.fromCodePoint(Number(code)),
    );
}
