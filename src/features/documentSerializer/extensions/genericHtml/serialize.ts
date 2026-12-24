import type { GenericHtmlAttrs } from "../../../../shared/markdownExtensions";
import type { ProseMirrorJSON, WalkContext } from "../../types";

export function visitHtml(
  node: { attrs: GenericHtmlAttrs; content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  // Raw inline HTML passes through unchanged rather than being stripped or escaped.
  return node.attrs.rawHtml;
}
