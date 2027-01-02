/**
 * Built-in editor commands that need only the editor itself (ADR 0013).
 * Slash-menu, toolbar and shortcut surfaces reference these by id.
 */

import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import {
  codeBlockToParagraphsAt,
  findEnclosingBlock,
  unwrapCalloutAt,
} from "./blockUnwrap";
import { emitExtensionEvent } from "./extensionEventBus";
import "./blockCommands";
import "./tableCommands";
import { registerEditorCommand, startCommandChain } from "./editorCommands";
import { insertFenceBlock } from "./fenceInsert";
import type { EditorCommandId } from "./editorCommands";
import { pasteMarkdownIntoEditor } from "../utils/copyMarkdown";
import { toggleListAcrossCellSelection } from "../utils/tableCellListToggle";

// Mirrors githubAlerts AlertType; core must not import extensions.
type AlertType = "NOTE" | "TIP" | "IMPORTANT" | "WARNING" | "CAUTION";

type ListId = Extract<EditorCommandId, "list.bullet" | "list.ordered">;

const HEADING_IDS = ["heading.set1", "heading.set2", "heading.set3"] as const;

// Slash heading ids map to levels 1..3 (setHeading, not toggle).
HEADING_IDS.forEach((id, index) => {
  registerEditorCommand({
    id,
    run: (editor) => {
      startCommandChain(editor)
        .setHeading({ level: (index + 1) as 1 | 2 | 3 })
        .run();
    },
  });
});

function runList(editor: Editor, kind: "bulletList" | "orderedList"): void {
  // A multi-cell selection needs the per-cell toggle; plain text does not.
  if (editor.state.selection instanceof CellSelection) {
    toggleListAcrossCellSelection(editor, kind);
    return;
  }

  const chain = startCommandChain(editor);
  if (kind === "bulletList") {
    chain.toggleBulletList().run();
  } else {
    chain.toggleOrderedList().run();
  }
}

const LISTS: Array<[ListId, "bulletList" | "orderedList"]> = [
  ["list.bullet", "bulletList"],
  ["list.ordered", "orderedList"],
];

for (const [id, kind] of LISTS) {
  registerEditorCommand({
    id,
    isActive: (editor) => editor.isActive(kind),
    run: (editor) => runList(editor, kind),
  });
}

registerEditorCommand({
  id: "list.task",
  isActive: (editor) => editor.isActive("taskList"),
  run: (editor) => {
    startCommandChain(editor).toggleTaskList().run();
  },
});

registerEditorCommand({
  id: "blockquote.set",
  run: (editor) => {
    startCommandChain(editor).setBlockquote().run();
  },
});

registerEditorCommand({
  id: "codeBlock.insertPlain",
  run: (editor) => {
    startCommandChain(editor).setCodeBlock({ language: "plaintext" }).run();
  },
});

registerEditorCommand({
  id: "horizontalRule.insert",
  run: (editor) => {
    startCommandChain(editor).setHorizontalRule().run();
  },
});

registerEditorCommand({
  id: "spreadsheet.insert",
  run: (editor) => {
    // Spreadsheets are external-only, so insert the node directly; the
    // NodeView prompts for a filename on mount when filePath is null.
    startCommandChain(editor)
      .insertContent({
        type: "linkedContentTable",
        attrs: {
          format: "spreadsheet",
          mode: "external",
          filePath: null,
          name: null,
        },
      })
      .run();
  },
});

const FENCES: Array<[EditorCommandId, string]> = [
  ["bpmn.insert", "```bpmn\n\n```"],
  ["dmn.insert", "```dmn\n\n```"],
  ["form.insert", "```form\n\n```"],
  [
    "d2.insert",
    "```d2\ndirection: right\nclient -> api: request\napi -> database\n```",
  ],
  ["dot.insert", "```dot\ndigraph G {\n  a -> b;\n}\n```"],
];

// Canvas types are external-only for new inserts (spec 276 FR-009): insert
// a linked-content block with no file yet; its NodeView prompts for the
// filename and creates the linked file, never an inline canvas fence.
for (const [id, format] of [
  ["drawing.insert", "drawing"],
  ["drawio.insert", "drawio"],
] as const) {
  registerEditorCommand({
    id,
    run: (editor) => {
      startCommandChain(editor)
        .insertContent({
          type: "linkedContent",
          attrs: { format, mode: "external", filePath: null, name: null },
        })
        .run();
    },
  });
}

for (const [id, fence] of FENCES) {
  registerEditorCommand({
    id,
    // Shared landing spot: card fences must not leave the selection inside
    // a NodeView with no editable contentDOM (spec 252).
    run: (editor) => insertFenceBlock(editor, fence),
  });
}

const CALLOUTS: Array<[EditorCommandId, string]> = [
  ["callout.note", "NOTE"],
  ["callout.warning", "WARNING"],
  ["callout.tip", "TIP"],
  ["callout.important", "IMPORTANT"],
  ["callout.caution", "CAUTION"],
];

for (const [id, kind] of CALLOUTS) {
  registerEditorCommand({
    id,
    run: (editor) => {
      startCommandChain(editor)
        .insertContent(`> [!${kind}]\n> `, { contentType: "markdown" })
        .run();
    },
  });
}

// ── Toolbar commands (toggle semantics; the slash menu uses set/insert) ─────

registerEditorCommand({
  id: "paragraph.set",
  isActive: (editor) => editor.isActive("paragraph"),
  run: (editor) => {
    startCommandChain(editor).setParagraph().run();
  },
});

const TOGGLE_HEADINGS = [
  "heading.toggle1",
  "heading.toggle2",
  "heading.toggle3",
  "heading.toggle4",
  "heading.toggle5",
] as const;

TOGGLE_HEADINGS.forEach((id, index) => {
  const level = (index + 1) as 1 | 2 | 3 | 4 | 5;

  registerEditorCommand({
    id,
    isActive: (editor) => editor.isActive("heading", { level }),
    run: (editor) => {
      editor.chain().focus().toggleHeading({ level }).run();
    },
  });
});

const MARKS: Array<[EditorCommandId, string]> = [
  ["format.bold", "bold"],
  ["format.italic", "italic"],
  ["format.underline", "underline"],
  ["format.highlight", "highlight"],
  ["format.strike", "strike"],
  ["format.code", "code"],
];

function toggleMark(editor: Editor, mark: string): void {
  const chain = editor.chain().focus();

  if (mark === "bold") {
    chain.toggleBold().run();
  } else if (mark === "italic") {
    chain.toggleItalic().run();
  } else if (mark === "underline") {
    chain.toggleUnderline().run();
  } else if (mark === "highlight") {
    chain.toggleHighlight().run();
  } else if (mark === "strike") {
    chain.toggleStrike().run();
  } else {
    chain.toggleCode().run();
  }
}

for (const [id, mark] of MARKS) {
  registerEditorCommand({
    id,
    isActive: (editor) => editor.isActive(mark),
    run: (editor) => toggleMark(editor, mark),
  });
}

registerEditorCommand({
  id: "blockquote.toggle",
  isActive: (editor) => editor.isActive("blockquote"),
  run: (editor) => {
    editor.chain().focus().toggleBlockquote().run();
  },
});

const ALERTS: Array<[EditorCommandId, AlertType]> = [
  ["alert.toggleNote", "NOTE"],
  ["alert.toggleTip", "TIP"],
  ["alert.toggleImportant", "IMPORTANT"],
  ["alert.toggleWarning", "WARNING"],
  ["alert.toggleCaution", "CAUTION"],
];

for (const [id, alertType] of ALERTS) {
  registerEditorCommand({
    id,
    isActive: (editor) => editor.isActive("githubAlert", { alertType }),
    run: (editor) => {
      editor.chain().focus().toggleAlert(alertType).run();
    },
  });
}

/**
 * Applies a block unwrap (core/blockUnwrap.ts) to the innermost `typeName`
 * block around the selection, so the commands and the block properties card
 * share one behaviour.
 */
function unwrapEnclosing(
  editor: Editor,
  typeName: string,
  unwrap: (tr: Transaction, pos: number) => boolean,
): void {
  const target = findEnclosingBlock(editor.state.selection, typeName);
  if (!target) return;
  const tr = editor.state.tr;
  if (unwrap(tr, target.pos)) editor.view.dispatch(tr);
  editor.commands.focus();
}

// Unwraps the whole callout: its content stays as normal blocks (spec 127 L3).
registerEditorCommand({
  id: "alert.remove",
  isEnabled: (editor) => editor.isActive("githubAlert"),
  run: (editor) => unwrapEnclosing(editor, "githubAlert", unwrapCalloutAt),
});

/**
 * Strips marks from the selection and makes it one code block. In an
 * existing code block only the language changes.
 */
function setCodeBlockNormalized(editor: Editor, language: string): void {
  const { state } = editor;
  const { from, to, empty } = state.selection;

  if (editor.isActive("codeBlock")) {
    editor.chain().focus().updateAttributes("codeBlock", { language }).run();
    return;
  }

  // Empty selection: setCodeBlock keeps the cursor inside the new block.
  if (empty) {
    editor.chain().focus().setCodeBlock({ language }).run();
    return;
  }

  const plainText = state.doc.textBetween(from, to, "\n");

  editor
    .chain()
    .focus()
    .deleteRange({ from, to })
    .insertContent({
      type: "codeBlock",
      attrs: { language },
      content: plainText ? [{ type: "text", text: plainText }] : undefined,
    })
    .run();
}

const CODE_LANGUAGES: Array<[EditorCommandId, string]> = [
  ["codeBlock.plaintext", "plaintext"],
  ["codeBlock.typescript", "typescript"],
  ["codeBlock.python", "python"],
  ["codeBlock.json", "json"],
  ["codeBlock.mermaid", "mermaid"],
  ["codeBlock.ofk", "ofk"],
];

for (const [id, language] of CODE_LANGUAGES) {
  registerEditorCommand({
    id,
    isEnabled: (editor) => !editor.isActive("table"),
    run: (editor) => setCodeBlockNormalized(editor, language),
  });
}

registerEditorCommand({
  id: "codeBlock.remove",
  isEnabled: (editor) => editor.isActive("codeBlock"),
  run: (editor) =>
    unwrapEnclosing(editor, "codeBlock", codeBlockToParagraphsAt),
});

registerEditorCommand({
  id: "markdown.paste",
  run: (editor) => {
    void pasteMarkdownIntoEditor(editor);
  },
});

registerEditorCommand({
  id: "format.clear",
  isEnabled: (editor) => editor.isEditable,
  run: (editor) => {
    editor.chain().focus().unsetAllMarks().run();
  },
});

registerEditorCommand({
  id: "wikiLink.insert",
  run: (editor) => {
    // The "[[" suggestion plugin opens its note picker when this text appears.
    startCommandChain(editor).insertContent("[[").run();
  },
});

const EXPORTS: Array<[EditorCommandId, () => void]> = [
  [
    "export.word",
    () => emitExtensionEvent("exportDocument", { format: "docx" }),
  ],
  ["export.pdf", () => emitExtensionEvent("exportDocument", { format: "pdf" })],
];

// One-click Undo and Redo on the toolbar (spec 124 FR-001).
registerEditorCommand({
  id: "history.undo",
  run: (editor) => {
    editor.chain().focus().undo().run();
  },
});

registerEditorCommand({
  id: "history.redo",
  run: (editor) => {
    editor.chain().focus().redo().run();
  },
});

// format.colour opens the main toolbar's colour picker, on the row or from »
// when Colour is hidden. Only the toolbar knows where the picker is, so it
// subscribes here.
const colourPickerListeners = new Set<() => void>();

/** Calls `listener` when `format.colour` runs; returns the unsubscribe function. */
export function onColourPickerRequest(listener: () => void): () => void {
  colourPickerListeners.add(listener);
  return () => {
    colourPickerListeners.delete(listener);
  };
}

registerEditorCommand({
  id: "format.colour",
  run: () => colourPickerListeners.forEach((listener) => listener()),
});

// export.git registers from its feature module (needs the sync flow).
for (const [id, run] of EXPORTS) {
  registerEditorCommand({ id, run });
}
