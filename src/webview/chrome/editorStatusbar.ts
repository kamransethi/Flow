/**
 * Per-document editor status strip. Workspace-wide values (Graph/Writing/Updates)
 * and the theme controls come from the shared Flow status bar; this module only
 * supplies the editor's unique diagram count, cursor position and file meta.
 */
import type { Editor } from "@tiptap/core";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { createFlowStatusbar, statusText } from "../shared/flowStatusbar";
import { createIcon } from "../core/uiDomButtons";
import type { EditorState } from "../core/editorState";

export interface EditorStatusValues {
  diagrams: number;
  line: number;
  column: number;
}

export interface EditorStatusbarController {
  el: HTMLElement;
  update(values: EditorStatusValues): void;
  updateFromEditor(editor: Editor, state: EditorState): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function createEditorStatusbar(): EditorStatusbarController {
  const diagrams = el(
    "button",
    "flow-status-item flow-status-diagrams",
  ) as HTMLButtonElement;
  diagrams.type = "button";
  diagrams.title = "Diagrams in this note";
  diagrams.setAttribute("aria-label", "Diagrams in this note");
  const diagramsLabel = el("span", "flow-status-label", "0 diagrams");
  diagrams.append(createIcon("note", 14), diagramsLabel);
  let diagramCount = 0;
  diagrams.addEventListener("click", () => {
    const first = document.querySelector<HTMLElement>(".ui-embed-card");
    if (diagramCount > 0 && first) {
      first.scrollIntoView?.({ block: "center", behavior: "smooth" });
      postTypedMessage(MessageType.SHOW_STATUS, {
        message: `This note has ${plural(diagramCount, "diagram")}. Showing the first one; edit or remove embeds in the document to change the count.`,
      });
      return;
    }
    postTypedMessage(MessageType.SHOW_STATUS, {
      message:
        "No diagrams in this note. Insert a diagram from the slash menu to see it counted here.",
    });
  });

  const cursor = statusText(
    "flow-status-meta flow-status-cursor",
    "Ln 1, Col 1",
  );
  const spaces = statusText("flow-status-meta", "Spaces: 2");
  const encoding = statusText("flow-status-meta", "UTF-8");

  const statusbar = createFlowStatusbar({
    fixed: true,
    end: [diagrams, cursor, spaces, encoding],
  });
  const bar = statusbar.el;
  bar.setAttribute("aria-label", "Document status");

  const update = (values: EditorStatusValues): void => {
    diagramCount = values.diagrams;
    diagramsLabel.textContent = plural(values.diagrams, "diagram");
    cursor.textContent = `Ln ${values.line}, Col ${values.column}`;
  };

  const updateFromEditor = (editor: Editor, _state: EditorState): void => {
    const pos = editor.state.selection.from;
    const before = editor.state.doc.textBetween(0, pos, "\n");
    const lines = before.split("\n");
    update({
      diagrams: document.querySelectorAll(".ui-embed-card").length,
      line: lines.length,
      column: lines[lines.length - 1].length + 1,
    });
  };

  return { el: bar, update, updateFromEditor };
}
