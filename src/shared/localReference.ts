/**
 * Normalises a markdown-relative file reference the same way on the webview
 * (candidate collection) and the host (authoritative path guard): strips
 * `?query` / `#fragment`, then URL-decodes. Query/fragment are stripped BEFORE
 * decoding so an encoded `%23` / `%3F` in a file name survives.
 *
 * Returns undefined for malformed percent-encoding or a NUL byte.
 */
export function normalizeLocalReference(rawSrc: string): string | undefined {
  const stripped = rawSrc.trim().replace(/[?#][\s\S]*$/, "");
  try {
    const decoded = decodeURIComponent(stripped);
    return decoded.includes("\0") ? undefined : decoded;
  } catch {
    return undefined;
  }
}
