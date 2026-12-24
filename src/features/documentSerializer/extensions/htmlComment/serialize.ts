import type { ProseMirrorJSON, WalkContext } from "../../types";

function rawTextOf(content: ProseMirrorJSON[] | undefined): string {
  return (content ?? []).map((c) => c.text ?? "").join("");
}

/**
 * Renders htmlCommentBlock/htmlCommentInline for HTML export. The raw text
 * already includes the `<!--`/`-->` delimiters, so this is a pure passthrough.
 */
export function visitHtml(
  node: { content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  return rawTextOf(node.content);
}
