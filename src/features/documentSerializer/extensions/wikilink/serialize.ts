import type { WikilinkAttrs } from "../../../../shared/markdownExtensions";
import type { WalkContext, ProseMirrorJSON } from "../../types";
import { escapeHtml } from "../../renderers/markUtils";
import { splitWikilinkIdentifier } from "../../../../shared/wikilinkSyntax";

const NOTE_EXT_RE = /\.(md|markdown)$/i;
const ATTACHMENT_EXT_RE =
  /\.(pdf|png|jpe?g|gif|svg|webp|bmp|ico|tiff?|csv|tsv|txt|xlsx?|docx?|pptx?|pptm|rtf|mp3|mp4|webm|wav|m4a|avi|mov)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico|tiff?)$/i;

function wikilinkHref(identifier: string): string {
  const { target, fragment } = splitWikilinkIdentifier(identifier);
  let path = target;
  if (path && !NOTE_EXT_RE.test(path) && !ATTACHMENT_EXT_RE.test(path)) {
    path = `${path}.md`;
  }
  return fragment ? `${path}#${fragment}` : path;
}

/**
 * Renders a wikilink for HTML export as a local anchor (or an image for an
 * embedded image), instead of a plain label.
 */
export function visitHtml(
  node: { attrs: WikilinkAttrs; content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  _walk: (child: ProseMirrorJSON) => string,
): string {
  const { identifier, alias, embedded } = node.attrs;
  const { target } = splitWikilinkIdentifier(identifier);
  const label = alias || identifier;
  if (embedded && IMAGE_EXT_RE.test(target)) {
    return `<img src="${escapeHtml(target)}" alt="${escapeHtml(alias || target)}">`;
  }
  return `<a class="wikilink-link" href="${escapeHtml(
    wikilinkHref(identifier),
  )}">${escapeHtml(label)}</a>`;
}
