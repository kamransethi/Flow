/**
 * Marked lexer normalizer — fixes a quirk where marked's block-level lexer
 * attaches extra blank-line newlines to the *preceding* token's `raw` string
 * instead of emitting a separate `space` token.
 *
 * Example: `## Title\n\n\n\n\n` → the heading token gets `raw: '## Title\n\n\n\n\n'`
 * instead of `raw: '## Title'` + a `{ type: 'space', raw: '\n\n\n\n\n' }` token.
 *
 * This makes it impossible to count the number of blank lines that followed
 * a block, which is needed for blank-line preservation on round-trip.
 *
 * `normalizeBlankLineGreedyTokens` splits off the trailing newlines (2+) from
 * any block-level token into a separate `space` token, so downstream code can
 * count them accurately.
 */

/** Subset of a marked token that we care about. */
export interface MarkedToken {
  type: string;
  raw: string;
  [key: string]: unknown;
}

/**
 * Block types that marked's lexer greedily attaches trailing blank-line
 * newlines to. Paragraph and space tokens are intentionally excluded.
 */
const GREEDY_BLOCK_TYPES = new Set([
  "heading",
  "table",
  "code",
  "hr",
  "html",
  "list",
  "blockquote",
]);

/**
 * Split trailing multi-newline sequences off greedy block tokens.
 *
 * If a block token ends with 2+ newlines, the trailing newlines are
 * removed from its `raw` and emitted as a separate `{ type: 'space', raw }` token.
 * A single trailing `\n` (the mandatory block terminator) is left alone.
 *
 * The `links` side-channel that marked attaches to the token array is
 * preserved on the returned array.
 */
export function normalizeBlankLineGreedyTokens(
  tokens: MarkedToken[],
): MarkedToken[] {
  const result: MarkedToken[] = [];

  for (const token of tokens) {
    if (!GREEDY_BLOCK_TYPES.has(token.type)) {
      result.push(token);
      continue;
    }

    // Match trailing sequence of 2+ newlines
    const trailingMatch = token.raw.match(/(\n{2,})$/);
    if (!trailingMatch) {
      result.push(token);
      continue;
    }

    const trailingNewlines = trailingMatch[1];
    const trimmedRaw = token.raw.slice(
      0,
      token.raw.length - trailingNewlines.length,
    );

    // Emit the trimmed block token
    result.push({ ...token, raw: trimmedRaw });

    // Emit the separated space token
    result.push({ type: "space", raw: trailingNewlines });
  }

  // Preserve the `links` side-channel that marked attaches to the array
  const links = (tokens as unknown as { links?: unknown }).links;
  if (links !== undefined) {
    (result as unknown as { links: unknown }).links = links;
  }

  return result;
}
