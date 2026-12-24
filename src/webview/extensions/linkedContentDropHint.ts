/**
 * "Drop to link" hint on linked-content blocks (spec 127 L5): while a file
 * from the Explorer is dragged over a block in File mode, the block shows a
 * dashed accent outline and a "Drop to link <type>" label inside the card.
 * The hint only reflects the drag; it never handles the drop, which still
 * reaches the editor so `features/fileLinkDrop.ts` links the file.
 * Styles: `.is-link-drop-target` and `.linked-content-drop-hint` in
 * `linkedContent.css`.
 */

import { isVscodeExplorerDrag } from "../utils/explorerDrag";

export const LINK_DROP_CLASS = "is-link-drop-target";
const HINT_CLASS = "linked-content-drop-hint";

/**
 * True for a drag that can carry a file to link: a VS Code Explorer drag or a
 * file URI list. Only `types` is readable before the drop.
 */
export function isFileLinkDrag(dt: DataTransfer | null | undefined): boolean {
  if (!dt) return false;
  if (isVscodeExplorerDrag(dt)) return true;
  return Array.from(dt.types ?? []).some(
    (t) => t.toLowerCase() === "text/uri-list",
  );
}

/** "Drop to link drawing"; acronyms such as BPMN keep their case. */
export function linkDropHintText(label: string): string {
  const words = label
    .trim()
    .split(/\s+/)
    .map((w) => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase()));
  return `Drop to link ${words.join(" ")}`;
}

export interface LinkDropHintOptions {
  /** The block's type label, e.g. "Drawing". */
  label: () => string;
  /** False hides the hint (the block is not in File mode). */
  enabled: () => boolean;
}

/**
 * Shows the hint on `target` while a file drag is over it. Returns a function
 * that removes the listeners and any visible hint.
 */
export function attachLinkDropHint(
  target: HTMLElement,
  opts: LinkDropHintOptions,
): () => void {
  let depth = 0;
  const hint = document.createElement("div");
  hint.className = HINT_CLASS;
  hint.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = `${HINT_CLASS}-label`;
  hint.append(text);

  const show = () => {
    target.classList.add(LINK_DROP_CLASS);
    text.textContent = linkDropHintText(opts.label());
    target.append(hint);
  };
  const hide = () => {
    depth = 0;
    target.classList.remove(LINK_DROP_CLASS);
    hint.remove();
  };

  const onEnter = (e: DragEvent) => {
    depth++;
    if (depth === 1 && opts.enabled() && isFileLinkDrag(e.dataTransfer)) {
      show();
    }
  };
  const onLeave = () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) hide();
  };

  target.addEventListener("dragenter", onEnter);
  target.addEventListener("dragleave", onLeave);
  target.addEventListener("drop", hide);
  target.addEventListener("dragend", hide);
  return () => {
    target.removeEventListener("dragenter", onEnter);
    target.removeEventListener("dragleave", onLeave);
    target.removeEventListener("drop", hide);
    target.removeEventListener("dragend", hide);
    hide();
  };
}
