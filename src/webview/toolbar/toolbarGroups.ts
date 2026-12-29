/**
 * The main toolbar as data (spec 124 FR-001). Every label, icon and shortcut
 * of a registered command comes from the registry (ADR 0013), so this file
 * only decides which commands appear, where, and in which order they hide.
 *
 * [Save] [Git] [Export ▾] | Undo Redo | [Paragraph ▾] | B I U S <> Highlight
 * Colour ▾ | • 1. ☐ Quote Code | Link Image Table ▾ [+ Insert ▾] | [Ask AI ▾]
 * » … Open as text, Copy link, Present, Properties, ⋯
 */

import type { Editor } from "@tiptap/core";
import { openBlockMenu } from "../core/blockMenu";
import {
  COMMAND_GROUP_LABELS,
  commandIcon,
  commandLabel,
  formatShortcut,
  getEditorCommand,
  type EditorCommandId,
} from "../core/editorCommands";
import { hasDirtyExternalDrafts } from "../core/pendingExternalWrites";
import type { MenuEntry } from "../core/uiDomOverlays";
import {
  COLUMN_ACTION_IDS,
  COLUMN_ALIGN_IDS,
  ROW_ACTION_IDS,
  SORT_ACTION_IDS,
} from "../utils/tableMenuActions";
import { toolbarAskAiEntries } from "../core/askAiEntries";
import {
  commandButton,
  commandEntry,
  isCommandActive,
  runCommandOnSelection,
} from "./toolbarCommands";
import type { ToolbarGroupConfig, ToolbarItem } from "./toolbarTypes";

function isDocumentDirty(): boolean {
  return Boolean(window.__docDirty) || hasDirtyExternalDrafts();
}

/**
 * Stage 2 overflow order (spec 124, "Overflow order"): 1 hides first. Items
 * not listed never hide: Save, Paragraph, Bold, Italic, Link, Bullet list,
 * Numbered list, the Properties toggle, » and ⋯.
 */
const HIDE_RANK = {
  present: 1,
  pageView: 2,
  export: 3,
  openAsText: 4,
  copyLink: 5,
  redo: 6,
  codeBlock: 7,
  quote: 8,
  taskList: 9,
  askAi: 10,
  table: 11,
  image: 12,
  strike: 13,
  underline: 14,
  inlineCode: 15,
  highlight: 16,
  colour: 17,
  undo: 18,
  saveToGit: 19,
  insert: 20,
  find: 21,
} as const;

/** Stage 1: these labels drop first, in this order. */
const LABEL_RANK = { askAi: 1, insert: 2 } as const;

const EXPORT_COMMANDS: EditorCommandId[] = ["export.word", "export.pdf"];

interface ParagraphSection {
  label?: string;
  ids: EditorCommandId[];
  /** Plain items that clear the block type, listed only while they apply. */
  removers?: EditorCommandId[];
}

/** Turn-into commands in menu order (spec 124 US4.1). */
const PARAGRAPH_SECTIONS: ParagraphSection[] = [
  {
    ids: [
      "paragraph.set",
      "heading.toggle1",
      "heading.toggle2",
      "heading.toggle3",
      "heading.toggle4",
      "heading.toggle5",
      "blockquote.toggle",
      "codeBlock.plaintext",
    ],
    removers: ["codeBlock.remove"],
  },
  {
    label: "Callouts",
    ids: [
      "alert.toggleNote",
      "alert.toggleTip",
      "alert.toggleImportant",
      "alert.toggleWarning",
      "alert.toggleCaution",
    ],
    removers: ["alert.remove"],
  },
];

const LIST_SECTION: ParagraphSection = {
  label: COMMAND_GROUP_LABELS.lists,
  ids: ["list.bullet", "list.ordered", "list.task"],
};

/** The plain-text code block stands for every language; its picker sets one. */
function isBlockActive(editor: Editor, id: EditorCommandId): boolean {
  if (id === "codeBlock.plaintext") return editor.isActive("codeBlock");
  return isCommandActive(editor, id);
}

const LABEL_ORDER: EditorCommandId[] = [
  ...PARAGRAPH_SECTIONS.flatMap((s) => s.ids),
  ...LIST_SECTION.ids,
].filter((id) => id !== "paragraph.set");

/** Label of the block the cursor is in, for the Paragraph trigger. */
function currentBlockLabel(editor: Editor): string {
  const active = LABEL_ORDER.find((id) => isBlockActive(editor, id));
  return commandLabel(active ?? "paragraph.set");
}

/**
 * Paragraph ▾ entries; the selection bar's Turn into ▾ adds Lists. "Remove
 * code block" and "Remove callout" appear only while the cursor is in one.
 */
export function paragraphEntries(
  editor: Editor,
  options: { lists?: boolean } = {},
): MenuEntry[] {
  const sections = options.lists
    ? [...PARAGRAPH_SECTIONS, LIST_SECTION]
    : PARAGRAPH_SECTIONS;
  const entries: MenuEntry[] = [];
  sections.forEach((section, index) => {
    if (index > 0) entries.push({ type: "separator" });
    if (section.label) entries.push({ type: "label", label: section.label });
    for (const id of section.ids) {
      entries.push({
        ...commandEntry(editor, id, { radio: true }),
        checked: isBlockActive(editor, id),
      });
    }
    for (const id of section.removers ?? []) {
      const entry = commandEntry(editor, id);
      if (!entry.disabled) entries.push(entry);
    }
  });
  return entries;
}

function exportEntries(editor: Editor): MenuEntry[] {
  return EXPORT_COMMANDS.map((id) => commandEntry(editor, id));
}

/** A registry command as a checkbox or radio item that follows `isActive`. */
function toggleEntry(
  editor: Editor,
  id: EditorCommandId,
  type: "checkbox" | "radio",
): MenuEntry {
  return {
    ...commandEntry(editor, id),
    type,
    checked: isCommandActive(editor, id),
    ...(type === "radio" ? { group: "table-align" } : {}),
  };
}

/** Insert table; inside a table the row, column and table actions instead. */
function tableEntries(editor: Editor): MenuEntry[] {
  if (!editor.isActive("table")) {
    return [commandEntry(editor, "table.openDialog")];
  }

  const items = (ids: readonly string[]): MenuEntry[] =>
    ids.map((id) => commandEntry(editor, id as EditorCommandId));
  const inPanels = getEditorCommand("table.toTable")?.isEnabled?.(editor);
  return [
    { type: "label", label: "Row" },
    ...items(ROW_ACTION_IDS),
    { type: "separator" },
    { type: "label", label: "Column" },
    ...items(COLUMN_ACTION_IDS),
    ...COLUMN_ALIGN_IDS.map((id) => toggleEntry(editor, id, "radio")),
    { type: "separator" },
    { type: "label", label: "Table" },
    ...items(SORT_ACTION_IDS),
    toggleEntry(editor, "table.headerRow", "checkbox"),
    ...items([
      "table.exportCsv",
      inPanels ? "table.toTable" : "table.toPanels",
    ]),
    ...items(["table.delete"]),
  ];
}

export interface ToolbarGroupsOptions {
  /** Text AI is on (ADR 0016); Ask AI ▾ exists only then. */
  aiText: boolean;
}

/** The left-hand groups of the main toolbar, left to right. */
export function buildToolbarGroups(
  editor: Editor,
  options: ToolbarGroupsOptions,
): ToolbarGroupConfig[] {
  const groups: ToolbarGroupConfig[] = [
    {
      id: "file",
      label: COMMAND_GROUP_LABELS.file,
      items: [
        {
          type: "button",
          id: "save",
          label: "Save",
          icon: "save",
          shortcut: formatShortcut({ mod: true, key: "S" }),
          hideRank: null,
          isEnabled: isDocumentDirty,
          isHighlighted: isDocumentDirty,
          disabledReason: "No unsaved changes",
          run: () => {
            void window.saveDocument?.();
          },
        },
        commandButton(editor, "export.git", {
          hideRank: HIDE_RANK.saveToGit,
        }),
        {
          type: "menu",
          id: "export",
          label: COMMAND_GROUP_LABELS.export,
          icon: "export",
          hideRank: HIDE_RANK.export,
          entries: () => exportEntries(editor),
        },
      ],
    },
    {
      id: "history",
      label: COMMAND_GROUP_LABELS.history,
      items: [
        commandButton(editor, "history.undo", { hideRank: HIDE_RANK.undo }),
        commandButton(editor, "history.redo", { hideRank: HIDE_RANK.redo }),
      ],
    },
    {
      id: "paragraph",
      label: "Text style",
      caption: "Style",
      items: [
        {
          type: "menu",
          id: "paragraph",
          label: () => currentBlockLabel(editor),
          tooltip: "Text style",
          showLabel: true,
          hideRank: null,
          entries: () => paragraphEntries(editor),
        },
        commandButton(editor, "format.bold"),
        commandButton(editor, "format.italic"),
        commandButton(editor, "format.underline", {
          hideRank: HIDE_RANK.underline,
        }),
        commandButton(editor, "format.strike", { hideRank: HIDE_RANK.strike }),
        commandButton(editor, "format.code", {
          hideRank: HIDE_RANK.inlineCode,
        }),
      ],
    },
    {
      id: "format",
      label: "Colour",
      caption: "Colour",
      items: [
        commandButton(editor, "format.highlight", {
          hideRank: HIDE_RANK.highlight,
          toggle: true,
        }),
        {
          type: "color",
          id: "colour",
          label: commandLabel("format.colour"),
          icon: commandIcon("format.colour"),
          hideRank: HIDE_RANK.colour,
          commandTarget: true,
        },
      ],
    },
    {
      id: "blocks",
      label: "Blocks",
      items: [
        commandButton(editor, "list.bullet"),
        commandButton(editor, "list.ordered"),
        commandButton(editor, "list.task", { hideRank: HIDE_RANK.taskList }),
        commandButton(editor, "blockquote.toggle", {
          hideRank: HIDE_RANK.quote,
        }),
        commandButton(editor, "codeBlock.plaintext", {
          hideRank: HIDE_RANK.codeBlock,
        }),
      ],
    },
    {
      id: "insert",
      label: "Insert",
      items: [
        commandButton(editor, "link.edit"),
        commandButton(editor, "image.hostPicker", {
          hideRank: HIDE_RANK.image,
        }),
        {
          type: "menu",
          id: "table",
          label: COMMAND_GROUP_LABELS.table,
          icon: commandIcon("table.openDialog"),
          // FR-007: never hides while the cursor is in a table.
          hideRank: () => (editor.isActive("table") ? null : HIDE_RANK.table),
          isActive: () => editor.isActive("table"),
          entries: () => tableEntries(editor),
        },
        {
          type: "popup",
          id: "insert",
          label: "Insert",
          overflowLabel: "Insert block…",
          icon: "add",
          showLabel: true,
          hideRank: HIDE_RANK.insert,
          labelRank: LABEL_RANK.insert,
          open: (anchor, onClose) =>
            openBlockMenu({
              editor,
              anchor,
              surface: "blockMenu",
              onClose,
            }),
        },
      ],
    },
  ];

  if (options.aiText) {
    groups.push({
      id: "askAi",
      label: commandLabel("selection.askAi"),
      caption: "Assist",
      items: [
        {
          type: "menu",
          id: "askAi",
          label: commandLabel("selection.askAi"),
          icon: commandIcon("selection.askAi"),
          showLabel: true,
          hideRank: HIDE_RANK.askAi,
          labelRank: LABEL_RANK.askAi,
          entries: () => toolbarAskAiEntries(editor),
        },
      ],
    });
  }
  return groups;
}

/**
 * The right-hand cluster before ⋯ (spec 124 US3.4), icon-only. Copy link
 * copies on click and also opens in the browser on a 600 ms press.
 */
export function buildToolbarEndItems(editor: Editor): ToolbarItem[] {
  return [
    {
      ...commandButton(editor, "search.open", {
        showLabel: true,
        itemId: "find",
        hideRank: HIDE_RANK.find,
      }),
      label: "Find",
      labelRank: 1,
    },
    commandButton(editor, "file.openAsText", {
      hideRank: HIDE_RANK.openAsText,
    }),
    commandButton(editor, "file.copyLink", {
      hideRank: HIDE_RANK.copyLink,
      tooltip: `${commandLabel("file.copyLink")} (long press: copy and open in browser)`,
      longPress: () => runCommandOnSelection(editor, "file.copyLinkAndOpen"),
    }),
    commandButton(editor, "view.pageView", {
      hideRank: HIDE_RANK.pageView,
      toggle: true,
    }),
    commandButton(editor, "view.present", { hideRank: HIDE_RANK.present }),
    commandButton(editor, "view.toggleProperties", { toggle: true }),
  ];
}
