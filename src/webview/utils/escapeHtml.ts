/**
 * Escape text for safe insertion into HTML (element content or a
 * double/single-quoted attribute value) via `innerHTML`-style string
 * building. Escapes all 5 characters that are unsafe in some HTML context:
 * `& < > " '`.
 *
 * Spec 105 (webview-architecture-consolidation) User Story 5: this was
 * duplicated (with varying entity coverage — some call sites omitted `"`
 * and/or `'`) across `fileLinks.ts`, `editorUtils.ts`, `CommandRegistry.ts`,
 * `tableClipboard.ts`, and `confirmation.ts`. Standardizing on the fullest
 * variant is always safe (escaping a character that didn't need escaping
 * in a given context never breaks rendering).
 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
