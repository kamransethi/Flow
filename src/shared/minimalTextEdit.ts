/**
 * Minimal text edit (spec 146 AC 10, 13, 14): the smallest single replace
 * that turns an existing document into new text, so the host never rewrites
 * text that did not change.
 *
 * The webview works in LF; the document may be LF, CRLF or mixed. The diff is
 * computed on the LF-normalised old text, then the range is mapped back to
 * offsets in the original text (never splitting a `\r\n` pair) and the
 * replacement is converted to the document's EOL. Text outside the range,
 * with whatever line endings it has, is left exactly as it was. The range
 * boundaries never fall between the halves of a UTF-16 surrogate pair.
 *
 * Pure: no VS Code API, so it is shared-safe and unit-testable.
 */

export interface MinimalTextEdit {
  /** Start offset in the ORIGINAL (un-normalised) old text. */
  start: number;
  /** End offset (exclusive) in the original old text. */
  end: number;
  /** Replacement text, already in the target EOL. */
  text: string;
}

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/**
 * Maps an offset in the LF-normalised text to the original text. `crlfAt`
 * holds, in ascending order, the normalised index of each `\n` that was a
 * `\r\n` in the original. An offset AT such a `\n` maps to before its `\r`.
 */
function toOriginalOffset(offset: number, crlfAt: number[]): number {
  let lo = 0;
  let hi = crlfAt.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (crlfAt[mid] < offset) lo = mid + 1;
    else hi = mid;
  }
  return offset + lo;
}

/**
 * Computes the single minimal replace from `oldText` to `newText`.
 *
 * @param oldText - Current document text, any EOL mix.
 * @param newText - New text from the webview (LF or CRLF; compared as LF).
 * @param eol - EOL the replacement text is written in.
 * @returns The edit, or `null` when the texts are equal once LF-normalised.
 */
export function computeMinimalTextEdit(
  oldText: string,
  newText: string,
  eol: "\n" | "\r\n",
): MinimalTextEdit | null {
  const crlfAt: number[] = [];
  let old: string;
  if (oldText.includes("\r\n")) {
    const parts: string[] = [];
    let from = 0;
    let removed = 0;
    for (
      let i = oldText.indexOf("\r\n");
      i >= 0;
      i = oldText.indexOf("\r\n", i + 2)
    ) {
      parts.push(oldText.slice(from, i));
      crlfAt.push(i - removed);
      removed++;
      from = i + 1;
    }
    parts.push(oldText.slice(from));
    old = parts.join("");
  } else {
    old = oldText;
  }
  const next = newText.replace(/\r\n/g, "\n");
  if (old === next) return null;

  const max = Math.min(old.length, next.length);
  let prefix = 0;
  while (prefix < max && old.charCodeAt(prefix) === next.charCodeAt(prefix)) {
    prefix++;
  }
  // Don't end the prefix between a high and a low surrogate.
  if (prefix > 0 && isHighSurrogate(old.charCodeAt(prefix - 1))) prefix--;

  let suffix = 0;
  const maxSuffix = max - prefix;
  while (
    suffix < maxSuffix &&
    old.charCodeAt(old.length - 1 - suffix) ===
      next.charCodeAt(next.length - 1 - suffix)
  ) {
    suffix++;
  }
  // Don't start the suffix on a low surrogate whose high half is replaced.
  if (suffix > 0 && isLowSurrogate(old.charCodeAt(old.length - suffix))) {
    suffix--;
  }

  const start = toOriginalOffset(prefix, crlfAt);
  const end = toOriginalOffset(old.length - suffix, crlfAt);
  let text = next.slice(prefix, next.length - suffix);
  if (eol === "\r\n") text = text.replace(/\n/g, "\r\n");
  return { start, end, text };
}
