import type { TaskItemAttrs } from "../../../../shared/markdownExtensions";
import type { ProseMirrorJSON, WalkContext } from "../../types";

function stripSingleParagraphWrapper(html: string): string {
  const trimmed = html.trim();
  const match = trimmed.match(/^<p>([\s\S]*)<\/p>$/i);
  return match ? match[1] : trimmed;
}

/**
 * Renders taskList for HTML export as a plain `<ul>` with a marker class;
 * visitHtmlItem renders the actual checkbox per item.
 */
export function visitHtml(
  node: { content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  walk: (child: ProseMirrorJSON) => string,
): string {
  return `<ul class="task-list">${(node.content ?? []).map(walk).join("")}</ul>`;
}

/**
 * Renders taskItem for HTML export as a disabled checkbox `<li>` reflecting
 * the `checked` attr.
 */
export function visitHtmlItem(
  node: { attrs: TaskItemAttrs; content?: ProseMirrorJSON[] },
  _ctx: WalkContext,
  walk: (child: ProseMirrorJSON) => string,
): string {
  // @turbodocx/html-to-docx doesn't preserve <input type="checkbox"> reliably:
  // it tends to split the bullet/checkbox and task text into separate paragraphs
  // in OOXML. Emit a plain-text checkbox glyph inline with the task text so the
  // DOCX output keeps both the state and the sentence together.
  const marker = node.attrs.checked ? "☑" : "☐";
  const body = stripSingleParagraphWrapper(
    (node.content ?? []).map(walk).join(""),
  );
  return `<li><span class="task-checkbox" aria-hidden="true">${marker}</span> ${body}</li>`;
}
