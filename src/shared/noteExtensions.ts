/**
 * Extensions treated as "notes" for markdown-link title resolution and
 * wikilink/hover-preview purposes — anything else (PDF, image, CSV, ...)
 * gets the file-existence-only preview instead of a parsed H1 title.
 *
 * Shared between the extension host (`wikilinkHandler.ts`, which reads the
 * target file to resolve a title) and the webview (`MarkdownFileLinkNode.ts`,
 * which decides whether a `[text](href)` link should render as a live,
 * title-resolving node) so the two sides never drift out of sync.
 */
export const NOTE_EXTENSIONS = new Set([
  ".md",
  ".markdown",
  ".mdx",
  ".mkd",
  ".mkdn",
]);
