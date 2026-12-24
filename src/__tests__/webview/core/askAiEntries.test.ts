/** @jest-environment jsdom */

/**
 * The one Ask AI entry builder (spec 124 FR-044): toolbar, selection bar and
 * context menus list the same typed prompts, and every list is empty while
 * text AI is off.
 */

jest.mock("../../../webview/core/aiRefineRequest", () => ({
  requestAiRefine: jest.fn(),
}));
jest.mock("../../../webview/core/aiPrompts", () => ({
  getCachedAiPrompts: jest.fn(() => []),
}));

import type { Editor } from "@tiptap/core";
import {
  SELECT_TEXT_HINT,
  documentAskAiEntries,
  selectionAskAiEntries,
  selectionAskAiSubmenu,
  toolbarAskAiEntries,
} from "../../../webview/core/askAiEntries";
import { setAiState } from "../../../webview/core/aiState";
import { registerEditorCommand } from "../../../webview/core/editorCommands";
import { NO_SELECTION_REASON } from "../../../webview/core/contextMenuClipboard";
import type { MenuEntry } from "../../../webview/core/uiDomOverlays";
import { AI_REFINE_MODES } from "../../../shared/aiModes";
import { getCachedAiPrompts } from "../../../webview/core/aiPrompts";
import { requestAiRefine } from "../../../webview/core/aiRefineRequest";

const askAiRun = jest.fn();
registerEditorCommand({
  id: "selection.askAi",
  isEnabled: (editor) => !editor.state.selection.empty,
  run: (editor) => askAiRun(editor),
});

function makeEditor(selectionEmpty: boolean) {
  const commands = {
    explainDocument: jest.fn(),
    clarifyDocument: jest.fn(),
    runQuickPrompt: jest.fn(),
  };
  const editor = {
    state: {
      selection: { from: 2, to: selectionEmpty ? 2 : 7, empty: selectionEmpty },
      doc: { textBetween: () => "hello" },
    },
    getText: () => "Title\nBody",
    commands,
  } as unknown as Editor;
  return { editor, commands };
}

const outline = (entries: readonly MenuEntry[]) =>
  entries.map((e) =>
    e.type === "separator" ? "|" : e.type === "label" ? `#${e.label}` : e.label,
  );

const item = (entries: readonly MenuEntry[], label: string) => {
  const found = entries.find((e) => e.type === "item" && e.label === label);
  if (found?.type !== "item") throw new Error(`No item "${label}"`);
  return found;
};

beforeEach(() => setAiState({ text: true, vision: false }));
afterEach(() => {
  setAiState({ text: false, vision: false });
  jest.clearAllMocks();
});

describe("with text AI off", () => {
  it("builds no Ask AI entries on any surface", () => {
    setAiState({ text: false, vision: true });
    const { editor } = makeEditor(false);
    expect(toolbarAskAiEntries(editor)).toEqual([]);
    expect(selectionAskAiEntries(editor)).toEqual([]);
    expect(documentAskAiEntries(editor)).toEqual([]);
    expect(selectionAskAiSubmenu(editor)).toBeNull();
  });

  it("builds them again once text AI is turned on", () => {
    setAiState({ text: false, vision: false });
    const { editor } = makeEditor(false);
    expect(toolbarAskAiEntries(editor)).toEqual([]);
    setAiState({ text: true, vision: false });
    expect(toolbarAskAiEntries(editor).length).toBeGreaterThan(0);
  });
});

describe("toolbarAskAiEntries", () => {
  it("lists the selection prompts, then the document prompts", () => {
    const { editor } = makeEditor(false);
    expect(outline(toolbarAskAiEntries(editor))).toEqual([
      "#Selection",
      "Custom…",
      "|",
      ...AI_REFINE_MODES.map((m) => m.label),
      "|",
      "#Document",
      "Summarize",
      "Clarify",
    ]);
  });

  it("shows a disabled hint instead of the selection prompts while nothing is selected", () => {
    const { editor } = makeEditor(true);
    const entries = toolbarAskAiEntries(editor);
    expect(outline(entries)).toEqual([
      "#Selection",
      SELECT_TEXT_HINT,
      "|",
      "#Document",
      "Summarize",
      "Clarify",
    ]);
    expect(item(entries, SELECT_TEXT_HINT).disabled).toBe(true);
    expect(item(entries, "Summarize").disabled).toBeFalsy();
  });

  it("runs the built-in document actions", () => {
    const { editor, commands } = makeEditor(true);
    const entries = toolbarAskAiEntries(editor);
    item(entries, "Summarize").onSelect?.(item(entries, "Summarize"));
    item(entries, "Clarify").onSelect?.(item(entries, "Clarify"));
    expect(commands.explainDocument).toHaveBeenCalled();
    expect(commands.clarifyDocument).toHaveBeenCalled();
  });

  it("lists saved prompts by scope instead of the built-ins", () => {
    (getCachedAiPrompts as jest.Mock).mockReturnValue([
      { name: "Fix tone", prompt: "Kinder", scope: "selection" },
      {
        name: "Outline",
        prompt: "Outline it",
        scope: "document",
        icon: "list-tree",
      },
    ]);
    const { editor, commands } = makeEditor(false);
    const entries = toolbarAskAiEntries(editor);
    expect(outline(entries)).toEqual([
      "#Selection",
      "Custom…",
      "|",
      "Fix tone",
      "|",
      "#Document",
      "Outline",
    ]);
    expect(item(entries, "Outline").icon).toBe("list-tree");

    item(entries, "Outline").onSelect?.(item(entries, "Outline"));
    expect(commands.runQuickPrompt).toHaveBeenCalledWith("Outline");

    item(entries, "Fix tone").onSelect?.(item(entries, "Fix tone"));
    expect(requestAiRefine).toHaveBeenCalledWith("Fix tone", "hello", 2, 7, {
      systemPromptText: "Kinder",
      documentContent: "Title\nBody",
      documentTitle: "Title",
    });
    (getCachedAiPrompts as jest.Mock).mockReturnValue([]);
  });
});

describe("selectionAskAiEntries", () => {
  it("disables every prompt with a reason while nothing is selected", () => {
    const { editor } = makeEditor(true);
    const items = selectionAskAiEntries(editor).filter(
      (e) => e.type === "item",
    );
    expect(items.length).toBe(AI_REFINE_MODES.length + 1);
    for (const entry of items) {
      expect(entry).toMatchObject({
        disabled: true,
        disabledReason: NO_SELECTION_REASON,
      });
    }
  });

  it("sends a built-in mode for the selected text", () => {
    const { editor } = makeEditor(false);
    const entries = selectionAskAiEntries(editor);
    const shorten = item(entries, "Shorten");
    shorten.onSelect?.(shorten);
    expect(requestAiRefine).toHaveBeenCalledWith("shorten", "hello", 2, 7);
  });

  it("runs the registry command for the custom instruction", () => {
    const { editor } = makeEditor(false);
    const custom = item(selectionAskAiEntries(editor), "Custom…");
    custom.onSelect?.(custom);
    expect(askAiRun).toHaveBeenCalledWith(editor);
  });
});
