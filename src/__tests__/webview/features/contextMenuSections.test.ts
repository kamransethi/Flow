/** @jest-environment jsdom */

/**
 * Entry builders behind the text, table and image context menus: native
 * clipboard actions, registry-rendered Copy/Paste as Markdown, the single
 * Ask AI submenu, and spell-check suggestions.
 */

jest.mock("../../../webview/features/aiRefineUI", () => ({
  requestAiRefine: jest.fn(),
  showCustomRefineInput: jest.fn(),
}));
jest.mock("../../../webview/core/aiRefineRequest", () => ({
  requestAiRefine: jest.fn(),
}));
jest.mock("../../../webview/core/aiPrompts", () => ({
  getCachedAiPrompts: jest.fn(() => []),
}));
jest.mock("../../../webview/extensions/spellCheck", () => ({
  triggerImmediateSpellCheck: jest.fn(),
}));

import type { Editor } from "@tiptap/core";
import {
  askAiEntry,
  deleteSelectionEntry,
  markdownClipboardEntries,
  spellCheckEntries,
} from "../../../webview/features/contextMenuSections";
import {
  clipboardEntries,
  NO_SELECTION_REASON,
} from "../../../webview/core/contextMenuClipboard";
import {
  commandLabel,
  commandShortcutLabel,
  registerEditorCommand,
} from "../../../webview/core/editorCommands";
import type { MenuItemEntry } from "../../../webview/core/uiDomOverlays";
import type { ContextMenuEntry } from "../../../webview/core/uiDomContextMenu";
import { AI_REFINE_MODES } from "../../../shared/aiModes";
import { requestAiRefine } from "../../../webview/core/aiRefineRequest";
import { getCachedAiPrompts } from "../../../webview/core/aiPrompts";
import { setAiState } from "../../../webview/core/aiState";

const asyncNoop = jest.fn();

registerEditorCommand({
  id: "markdown.paste",
  run: (editor) => asyncNoop(editor),
});
registerEditorCommand({
  id: "selection.askAi",
  isEnabled: (editor) => !editor.state.selection.empty,
  run: (editor) => asyncNoop("askAi", editor),
});

function makeEditor(selectionEmpty: boolean): Editor {
  const run = jest.fn();
  return {
    state: {
      selection: { from: 0, to: selectionEmpty ? 0 : 5, empty: selectionEmpty },
      doc: { textBetween: () => "selected" },
    },
    getText: () => "Title\nbody",
    chain: jest.fn(() => ({
      focus: () => ({
        deleteSelection: () => ({ run }),
        insertContentAt: () => ({ run }),
      }),
    })),
  } as unknown as Editor;
}

const items = (entries: ContextMenuEntry[]) =>
  entries.filter((e) => e.type !== "separator" && e.type !== "label");

const byLabel = (entries: ContextMenuEntry[], label: string) =>
  entries.find((e) => e.type !== "separator" && e.label === label);

function item(
  entries: readonly ContextMenuEntry[],
  label: string,
): MenuItemEntry {
  const found = entries.find(
    (e): e is MenuItemEntry => e.type === "item" && e.label === label,
  );
  if (!found) throw new Error(`No item "${label}"`);
  return found;
}

afterEach(() => {
  jest.clearAllMocks();
});

describe("clipboardEntries", () => {
  it("offers Cut, Copy and Paste with OS-aware shortcut hints", () => {
    const entries = clipboardEntries(makeEditor(false));

    expect(items(entries).map((e) => (e as { label: string }).label)).toEqual([
      "Cut",
      "Copy",
      "Paste",
    ]);
    const cut = byLabel(entries, "Cut") as { shortcut: string };
    expect(cut.shortcut).toMatch(/^(⌘X|Ctrl\+X)$/);
  });

  it("adds Paste without formatting only when asked", () => {
    expect(
      byLabel(clipboardEntries(makeEditor(false)), "Paste without formatting"),
    ).toBeUndefined();
    expect(
      byLabel(
        clipboardEntries(makeEditor(false), {
          withPasteWithoutFormatting: true,
        }),
        "Paste without formatting",
      ),
    ).toBeDefined();
  });

  it("disables Cut and Copy with a reason while nothing is selected and guarded", () => {
    const guarded = clipboardEntries(makeEditor(true), {
      withSelectionGuard: true,
    });
    for (const label of ["Cut", "Copy"]) {
      expect(byLabel(guarded, label)).toMatchObject({
        disabled: true,
        disabledReason: NO_SELECTION_REASON,
      });
    }
    expect(byLabel(guarded, "Paste")).not.toMatchObject({ disabled: true });

    const open = clipboardEntries(makeEditor(false), {
      withSelectionGuard: true,
    });
    expect(byLabel(open, "Cut")).not.toMatchObject({ disabled: true });
  });
});

describe("markdownClipboardEntries", () => {
  it("takes label, icon and shortcut from the registry", () => {
    const [copy, paste] = markdownClipboardEntries(makeEditor(false)) as Array<{
      label: string;
      shortcut?: string;
      id: string;
    }>;

    expect(copy.label).toBe(commandLabel("markdown.copy"));
    expect(copy.shortcut).toBe(commandShortcutLabel("markdown.copy"));
    expect(paste.label).toBe(commandLabel("markdown.paste"));
    expect(paste.shortcut).toBe(commandShortcutLabel("markdown.paste"));
  });

  it("disables Copy as Markdown without a selection, with a reason", () => {
    const [copy] = markdownClipboardEntries(makeEditor(true));
    expect(copy).toMatchObject({
      disabled: true,
      disabledReason: NO_SELECTION_REASON,
    });
  });

  it("runs the registry commands", () => {
    const editor = makeEditor(false);
    const paste = item(
      markdownClipboardEntries(editor),
      commandLabel("markdown.paste"),
    );
    paste.onSelect?.(paste);
    expect(asyncNoop).toHaveBeenCalledWith(editor);
  });
});

describe("deleteSelectionEntry", () => {
  it("is a danger item and disabled with a reason when guarded without a selection", () => {
    expect(deleteSelectionEntry(makeEditor(false))).toMatchObject({
      danger: true,
      disabled: false,
    });
    expect(
      deleteSelectionEntry(makeEditor(true), { withSelectionGuard: true }),
    ).toMatchObject({ disabled: true, disabledReason: NO_SELECTION_REASON });
  });
});

describe("askAiEntry", () => {
  beforeEach(() => setAiState({ text: true, vision: false }));
  afterEach(() => setAiState({ text: false, vision: false }));

  it("is absent while text AI is off and back on the next build once it is on", () => {
    setAiState({ text: false, vision: true });
    expect(askAiEntry(makeEditor(false))).toBeNull();
    setAiState({ text: true, vision: false });
    expect(askAiEntry(makeEditor(false))).not.toBeNull();
  });

  it("is one registry-labelled submenu, disabled without a selection", () => {
    const empty = askAiEntry(makeEditor(true));
    expect(empty).toMatchObject({
      type: "submenu",
      label: commandLabel("selection.askAi"),
      disabled: true,
      disabledReason: NO_SELECTION_REASON,
    });
    expect(askAiEntry(makeEditor(false))!.disabled).toBe(false);
  });

  it("lists a custom instruction first, then the built-in modes", () => {
    const labels = items([...askAiEntry(makeEditor(false))!.items]).map(
      (e) => (e as { label: string }).label,
    );
    expect(labels).toEqual(["Custom…", ...AI_REFINE_MODES.map((m) => m.label)]);
  });

  it("lists the saved selection prompts instead of the built-ins when present", () => {
    (getCachedAiPrompts as jest.Mock).mockReturnValueOnce([
      { name: "Fix tone", prompt: "Make it kinder", scope: "selection" },
      { name: "Whole doc", prompt: "x", scope: "document" },
    ]);
    const editor = makeEditor(false);
    const sub = askAiEntry(editor)!;
    const labels = items([...sub.items]).map(
      (e) => (e as { label: string }).label,
    );
    expect(labels).toEqual(["Custom…", "Fix tone"]);

    const tone = item([...sub.items], "Fix tone");
    tone.onSelect?.(tone);
    expect(requestAiRefine).toHaveBeenCalledWith(
      "Fix tone",
      "selected",
      0,
      5,
      expect.objectContaining({ systemPromptText: "Make it kinder" }),
    );
  });

  it("runs the registry command for the custom instruction", () => {
    const editor = makeEditor(false);
    const custom = item([...askAiEntry(editor)!.items], "Custom…");
    custom.onSelect?.(custom);
    expect(asyncNoop).toHaveBeenCalledWith("askAi", editor);
  });
});

describe("spellCheckEntries", () => {
  const ctx = {
    word: "teh",
    from: 3,
    to: 6,
    suggestions: ["the", "ten", "tech", "tea", "tee", "ted", "tel"],
  };

  it("is empty without a misspelled word", () => {
    expect(spellCheckEntries(makeEditor(false), null)).toEqual([]);
  });

  it("offers at most five suggestions, then Ignore all and Add to dictionary", () => {
    const labels = items(spellCheckEntries(makeEditor(false), ctx)).map(
      (e) => (e as { label: string }).label,
    );
    expect(labels).toEqual([
      "the",
      "ten",
      "tech",
      "tea",
      "tee",
      "Ignore all",
      "Add to dictionary",
    ]);
  });

  it("ends with a separator so it can lead the menu", () => {
    const entries = spellCheckEntries(makeEditor(false), ctx);
    expect(entries[0]).toMatchObject({ label: "the" });
    expect(entries[entries.length - 1]).toEqual({ type: "separator" });
  });

  it("omits the divider between suggestions and actions when there are none", () => {
    const entries = spellCheckEntries(makeEditor(false), {
      ...ctx,
      suggestions: [],
    });
    expect(entries.filter((e) => e.type === "separator")).toHaveLength(1);
  });
});
