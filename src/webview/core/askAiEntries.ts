/**
 * The one builder of the Ask AI menus (spec 124 FR-044, P17): the toolbar's
 * Ask AI menu, the selection bar and the text, table and image context menus
 * all build their Ask AI entries here, so they offer the same saved prompts
 * under the same label and icon.
 *
 * Every list is empty while text AI is off (ADR 0016); surfaces build their
 * menus when they open, so the next open reflects a switch change.
 */

import type { Editor } from "@tiptap/core";
import {
  AI_REFINE_MODES,
  CUSTOM_REFINE_ENTRY,
  type AiRefineMode,
} from "../../shared/aiModes";
import { getAiState } from "./aiState";
import { getCachedAiPrompts, type AiPrompt } from "./aiPrompts";
import { requestAiRefine } from "./aiRefineRequest";
import { NO_SELECTION_REASON } from "./contextMenuClipboard";
import {
  commandIcon,
  commandLabel,
  isCommandAvailable,
  runEditorCommand,
} from "./editorCommands";
import {
  actionMenuEntry,
  commandMenuEntry,
  type MenuAction,
  type SubmenuEntry,
} from "./uiDomContextMenu";
import type { MenuEntry, MenuItemEntry } from "./uiDomOverlays";

/** One entry of an Ask AI list, before it becomes a menu item. */
export type AskAiPrompt =
  /** Opens the custom instruction input for the selection. */
  | { kind: "custom" }
  /** A built-in refine mode, used while no selection prompt is saved. */
  | { kind: "mode"; mode: AiRefineMode }
  /** A saved Quick prompt with selection or document scope. */
  | { kind: "saved"; prompt: AiPrompt }
  /** A built-in document action, used while no document prompt is saved. */
  | { kind: "documentAction"; action: "summarize" | "clarify" };

const DOCUMENT_ACTIONS: ReadonlyArray<{
  action: "summarize" | "clarify";
  label: string;
  icon: string;
}> = [
  { action: "summarize", label: "Summarize", icon: "sparkle" },
  { action: "clarify", label: "Clarify", icon: "checklist" },
];

/** Shown in the toolbar's Selection section while nothing is selected. */
export const SELECT_TEXT_HINT = "Select text to refine it";

/** Prompts for the selected text: saved selection prompts, else the built-in modes. */
export function selectionAskAiPrompts(): AskAiPrompt[] {
  const saved = getCachedAiPrompts().filter((p) => p.scope === "selection");
  return saved.length > 0
    ? saved.map((prompt): AskAiPrompt => ({ kind: "saved", prompt }))
    : AI_REFINE_MODES.map((mode): AskAiPrompt => ({ kind: "mode", mode }));
}

/** Prompts for the whole document: saved document prompts, else Summarize and Clarify. */
export function documentAskAiPrompts(): AskAiPrompt[] {
  const saved = getCachedAiPrompts().filter((p) => p.scope === "document");
  return saved.length > 0
    ? saved.map((prompt): AskAiPrompt => ({ kind: "saved", prompt }))
    : DOCUMENT_ACTIONS.map(({ action }): AskAiPrompt => ({
        kind: "documentAction",
        action,
      }));
}

function selectedRange(editor: Editor) {
  const { from, to } = editor.state.selection;
  return { from, to, text: editor.state.doc.textBetween(from, to, "\n") };
}

function documentTitle(text: string): string {
  return (
    text
      .split("\n")
      .find((line) => line.trim().length > 0)
      ?.trim() ?? ""
  );
}

function selectionPromptEntry(
  editor: Editor,
  prompt: AskAiPrompt,
): MenuItemEntry | null {
  switch (prompt.kind) {
    case "custom":
      return {
        type: "item",
        id: "ai.selection.custom",
        label: CUSTOM_REFINE_ENTRY.label,
        icon: "edit",
        onSelect: () => runEditorCommand("selection.askAi", editor),
      };
    case "mode":
      return {
        type: "item",
        id: `ai.selection.${prompt.mode.mode}`,
        label: prompt.mode.label,
        onSelect: () => {
          const { from, to, text } = selectedRange(editor);
          requestAiRefine(prompt.mode.mode, text, from, to);
        },
      };
    case "saved": {
      const { name, prompt: instruction } = prompt.prompt;
      return {
        type: "item",
        id: `ai.selection.${name}`,
        label: name,
        onSelect: () => {
          const { from, to, text } = selectedRange(editor);
          const docText = editor.getText();
          requestAiRefine(name, text, from, to, {
            systemPromptText: instruction,
            documentContent: docText,
            documentTitle: documentTitle(docText),
          });
        },
      };
    }
    default:
      return null;
  }
}

function documentPromptEntry(
  editor: Editor,
  prompt: AskAiPrompt,
): MenuItemEntry | null {
  if (prompt.kind === "saved") {
    const { name, icon } = prompt.prompt;
    return {
      type: "item",
      id: `ai.document.${name}`,
      label: name,
      icon: icon ?? "sparkle",
      onSelect: () => editor.commands.runQuickPrompt(name),
    };
  }
  if (prompt.kind === "documentAction") {
    const def = DOCUMENT_ACTIONS.find((a) => a.action === prompt.action)!;
    return {
      type: "item",
      id: `ai.document.${def.action}`,
      label: def.label,
      icon: def.icon,
      onSelect: () =>
        def.action === "summarize"
          ? editor.commands.explainDocument()
          : editor.commands.clarifyDocument(),
    };
  }
  return null;
}

const isEntry = (entry: MenuItemEntry | null): entry is MenuItemEntry =>
  entry !== null;

/** Custom instruction, a separator, then the selection prompts. */
function selectionPromptEntries(editor: Editor): MenuEntry[] {
  return [
    selectionPromptEntry(editor, { kind: "custom" })!,
    { type: "separator" },
    ...selectionAskAiPrompts()
      .map((p) => selectionPromptEntry(editor, p))
      .filter(isEntry),
  ];
}

/**
 * Prompts that act on the selected text, each disabled with a reason while
 * nothing is selected. Empty while text AI is off.
 */
export function selectionAskAiEntries(editor: Editor): MenuEntry[] {
  if (!isCommandAvailable("selection.askAi")) return [];
  const trigger = commandMenuEntry(editor, "selection.askAi", {
    disabledReason: NO_SELECTION_REASON,
  });
  const entries = selectionPromptEntries(editor);
  if (!trigger.disabled) return entries;
  return entries.map((entry) =>
    entry.type === "item"
      ? { ...entry, disabled: true, disabledReason: trigger.disabledReason }
      : entry,
  );
}

/** Prompts that act on the whole document. Empty while text AI is off. */
export function documentAskAiEntries(editor: Editor): MenuEntry[] {
  if (!getAiState().text) return [];
  return documentAskAiPrompts()
    .map((p) => documentPromptEntry(editor, p))
    .filter(isEntry);
}

/**
 * The toolbar's Ask AI menu: the Selection section (or a hint to select text),
 * then the Document section. Empty while text AI is off.
 */
export function toolbarAskAiEntries(editor: Editor): MenuEntry[] {
  if (!getAiState().text) return [];
  const hasSelection = !commandMenuEntry(editor, "selection.askAi").disabled;
  return [
    { type: "label", label: "Selection" },
    ...(hasSelection
      ? selectionAskAiEntries(editor)
      : [
          {
            type: "item" as const,
            id: "ai.selection.hint",
            label: SELECT_TEXT_HINT,
            icon: "info",
            disabled: true,
          },
        ]),
    { type: "separator" },
    { type: "label", label: "Document" },
    ...documentAskAiEntries(editor),
  ];
}

/**
 * The context menus' Ask AI submenu: the registry command's label and icon,
 * disabled while nothing is selected. Null while text AI is off.
 */
export function selectionAskAiSubmenu(editor: Editor): SubmenuEntry | null {
  if (!isCommandAvailable("selection.askAi")) return null;
  const trigger = commandMenuEntry(editor, "selection.askAi", {
    disabledReason: NO_SELECTION_REASON,
  });
  return {
    type: "submenu",
    id: trigger.id,
    label: trigger.label,
    icon: trigger.icon,
    disabled: trigger.disabled,
    disabledReason: trigger.disabledReason,
    items: selectionPromptEntries(editor),
  };
}

/**
 * The image menus' Ask AI submenu around the image ask actions (question,
 * explain, extract text), under the registry command's label and icon. Null
 * when there are no actions (vision AI off, ADR 0016).
 */
export function imageAskAiSubmenu(
  actions: readonly MenuAction[],
): SubmenuEntry | null {
  if (actions.length === 0) return null;
  return {
    type: "submenu",
    id: "image.askAi",
    label: commandLabel("selection.askAi"),
    icon: commandIcon("selection.askAi"),
    items: actions.map((a) => actionMenuEntry(a)),
  };
}
