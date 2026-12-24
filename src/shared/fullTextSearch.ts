/**
 * Wording shared by every surface that needs full-text search (spec 172 B2).
 * No vscode, no host imports: the MCP server, the LM tools and the editor all
 * use it.
 */

/** Setting key and Settings page anchor for the opt-in. */
export const FULL_TEXT_SEARCH_SETTING_ANCHOR = "indexer.fullTextSearch";

export const FULL_TEXT_SEARCH_OFF_MESSAGE =
  "Full-text search is off. Turn on Settings → Index → Full-text search to search inside files.";

/** Appended to the descriptions of the tools that search inside files. */
export const FULL_TEXT_SEARCH_TOOL_NOTE =
  "Needs Settings → Index → Full-text search turned on in the editor; when it is off the result carries a `note` saying so.";

/**
 * True when a loaded graph has documents but no stored text, i.e. full-text
 * search is off (an off workspace has no search.json).
 */
export function isFullTextOff(
  documentCount: number,
  bodyCount: number,
): boolean {
  return documentCount > 0 && bodyCount === 0;
}
