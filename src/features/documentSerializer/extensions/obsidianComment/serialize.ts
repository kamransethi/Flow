import type { ProseMirrorJSON, WalkContext } from "../../types";

/**
 * Obsidian review comments are internal annotations: never exported to HTML,
 * PDF or DOCX (spec 203 FR-003). The whole annotation disappears.
 */
export function visitHtml(
  _node: { content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  return "";
}
