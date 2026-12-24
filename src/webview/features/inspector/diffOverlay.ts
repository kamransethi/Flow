/** Read-only side-by-side diff laid over the editor surface. */

import { MergeView } from "@codemirror/merge";
import { EditorState } from "@codemirror/state";
import { markdown } from "@codemirror/lang-markdown";
import { createButton } from "../../core/uiDomButtons";

export interface DiffOverlay {
  show(original: string, modified: string, label: string): void;
  hide(): void;
}

export function createDiffOverlay(): DiffOverlay {
  let overlayEl: HTMLElement | null = null;
  let mergeView: MergeView | null = null;

  const hide = (): void => {
    mergeView?.destroy();
    mergeView = null;
    overlayEl?.remove();
    overlayEl = null;
  };

  const show = (original: string, modified: string, label: string): void => {
    hide();

    const overlay = document.createElement("div");
    overlay.className = "diff-overlay";
    overlay.setAttribute("role", "region");
    overlay.setAttribute("aria-label", "Changes");

    const toolbar = document.createElement("div");
    toolbar.className = "diff-overlay-toolbar";
    const info = document.createElement("span");
    info.className = "diff-overlay-info";
    info.textContent = label;
    toolbar.append(
      createButton({
        label: "Return to editor",
        iconStart: "arrow-left",
        variant: "secondary",
        size: "sm",
        extraClass: "diff-overlay-back",
        onClick: hide,
      }),
      info,
    );

    const mergeContainer = document.createElement("div");
    mergeContainer.className = "diff-overlay-merge";
    overlay.append(toolbar, mergeContainer);

    const readOnly = EditorState.readOnly.of(true);
    const language = markdown();
    mergeView = new MergeView({
      a: { doc: original, extensions: [readOnly, language] },
      b: { doc: modified, extensions: [readOnly, language] },
      parent: mergeContainer,
      highlightChanges: true,
      gutter: true,
      collapseUnchanged: { margin: 3, minSize: 4 },
    });

    const surface =
      document.querySelector<HTMLElement>(".editor-surface") ?? document.body;
    surface.style.position = "relative";
    surface.append(overlay);
    overlayEl = overlay;
  };

  return { show, hide };
}
