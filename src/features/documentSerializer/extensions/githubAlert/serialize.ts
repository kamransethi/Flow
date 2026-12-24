import type { GithubAlertAttrs } from "../../../../shared/markdownExtensions";
import type { ProseMirrorJSON, WalkContext } from "../../types";

/**
 * Renders a github alert for HTML export (PDF + DOCX path).
 *
 * Emits a <blockquote> with class="github-alert github-alert-{type}" and
 * data-alert-type="{TYPE}" so that:
 *   1. `injectAlertHeaders` in exportStyles.ts fires (it matches on
 *      `blockquote[data-alert-type]`) and injects the icon + label.
 *   2. The DOCX/PDF CSS selectors (.github-alert, .github-alert-note, etc.)
 *      match and apply the border-left colour.
 */
export function visitHtml(
  node: { attrs: GithubAlertAttrs; content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  walk: (child: ProseMirrorJSON) => string,
): string {
  const alertType = node.attrs.alertType;
  const upper = alertType.toUpperCase();
  const lower = upper.toLowerCase();
  const children = (node.content ?? []).map(walk).join("");
  return (
    `<blockquote class="github-alert github-alert-${lower}" data-alert-type="${upper}">` +
    children +
    `</blockquote>`
  );
}
