import { escapeHtml } from "./escapeHtml";

/**
 * HTML for a search-result snippet with the match wrapped in `<mark>`.
 *
 * `matchStart`/`matchEnd` are offsets into the raw `text`. Each piece is
 * escaped separately — slicing an already-escaped string with raw offsets
 * would shift the highlight past every `&`, `<` or quote before the match.
 */
export function highlightSnippet(
  text: string,
  matchStart: number,
  matchEnd: number,
): string {
  return (
    escapeHtml(text.slice(0, matchStart)) +
    "<mark>" +
    escapeHtml(text.slice(matchStart, matchEnd)) +
    "</mark>" +
    escapeHtml(text.slice(matchEnd))
  );
}
