/** @jest-environment jsdom */

/**
 * Text context menu: registry-sourced entries, the single emoji picker path,
 * danger Delete last, and no literal labels for registered commands.
 */

jest.mock("../../../webview/features/aiRefineUI", () => ({
  requestAiRefine: jest.fn(),
  showCustomRefineInput: jest.fn(),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: jest.fn(() => []),
}));
jest.mock("../../../webview/extensions/spellCheck", () => ({
  triggerImmediateSpellCheck: jest.fn(),
}));

import * as fs from "fs";
import * as path from "path";
import type { Editor } from "@tiptap/core";
import { textMenuEntries } from "../../../webview/features/contextMenu";
import { closeEmojiPicker } from "../../../webview/features/emojiPicker";
import {
  commandIcon,
  commandLabel,
  commandShortcutLabel,
  listEditorCommands,
  registerEditorCommand,
} from "../../../webview/core/editorCommands";
import type { ContextMenuEntry } from "../../../webview/core/uiDomContextMenu";
import type { MenuItemEntry } from "../../../webview/core/uiDomOverlays";
import { orderContextMenuEntries } from "../../../webview/core/uiDomContextMenu";
import { tableMenuEntries } from "../../../webview/features/tableContextMenu";
import { setAiState } from "../../../webview/core/aiState";

function makeEditor(): Editor {
  const run = jest.fn();
  const chain = {
    focus: () => chain,
    insertContent: () => ({ run }),
    deleteSelection: () => ({ run }),
    unsetAllMarks: () => ({ run }),
    clearNodes: () => chain,
  };
  return {
    state: {
      selection: { from: 0, to: 5, head: 5, empty: false },
      doc: { textBetween: () => "hello" },
    },
    view: {
      coordsAtPos: () => ({ left: 10, bottom: 20 }),
      focus: jest.fn(),
    },
    commands: { focus: jest.fn() },
    isActive: () => false,
    can: () => ({ chain: () => ({ focus: () => ({ run: () => true }) }) }),
    getText: () => "hello",
    chain: () => chain,
  } as unknown as Editor;
}

function item(entries: readonly ContextMenuEntry[], id: string): MenuItemEntry {
  const found = entries.find(
    (e): e is MenuItemEntry => e.type === "item" && e.id === id,
  );
  if (!found) throw new Error(`No item ${id}`);
  return found;
}

afterEach(() => {
  closeEmojiPicker();
  document.body.innerHTML = "";
  setAiState({ text: false, vision: false });
});

/** What the menu renders: ordered, separators as "|", items by id or label. */
function outline(entries: readonly ContextMenuEntry[]): string[] {
  return orderContextMenuEntries(entries).map((e) =>
    e.type === "separator"
      ? "|"
      : e.type === "label"
        ? `#${e.label}`
        : (e.id ?? e.label),
  );
}

const SPELL = { word: "recieve", from: 1, to: 8, suggestions: ["receive"] };

describe("textMenuEntries", () => {
  const point = { x: 120, y: 80 };

  it.each(["link.edit", "emoji.insert"] as const)(
    "renders %s from the registry",
    (id) => {
      const entry = item(textMenuEntries(makeEditor(), point, null), id);
      expect(entry.label).toBe(commandLabel(id));
      expect(entry.icon).toBe(commandIcon(id));
      expect(entry.shortcut).toBe(commandShortcutLabel(id));
    },
  );

  it("ends with a danger Delete", () => {
    const entries = textMenuEntries(makeEditor(), point, null);
    expect(entries[entries.length - 1]).toMatchObject({
      label: "Delete selection",
      danger: true,
    });
  });

  it("orders clipboard, Markdown, Format and Turn into, Link and Emoji, then Delete while AI is off", () => {
    setAiState({ text: false, vision: false });
    expect(outline(textMenuEntries(makeEditor(), point, null))).toEqual([
      "clipboard.cut",
      "clipboard.copy",
      "clipboard.paste",
      "clipboard.pastePlain",
      "|",
      "markdown.copy",
      "markdown.paste",
      "|",
      "format",
      "turnInto",
      "|",
      "link.edit",
      "emoji.insert",
      "|",
      "selection.delete",
    ]);
  });

  it("adds Ask AI, but never Ask agent, before Delete while text AI is on", () => {
    setAiState({ text: true, vision: false });
    const order = outline(textMenuEntries(makeEditor(), point, null));
    expect(order.slice(-4)).toEqual([
      "|",
      "selection.askAi",
      "|",
      "selection.delete",
    ]);
    expect(order.join("|")).not.toMatch(/askAgent/i);
  });

  it("adds Block properties after Emoji only in a code block or callout", () => {
    let inBlock = true;
    const run = jest.fn();
    registerEditorCommand({
      id: "block.properties",
      isEnabled: () => inBlock,
      run,
    });
    const entries = textMenuEntries(makeEditor(), point, null);
    const order = outline(entries);
    expect(
      order.slice(
        order.indexOf("emoji.insert"),
        order.indexOf("block.properties") + 1,
      ),
    ).toEqual(["emoji.insert", "block.properties"]);
    const entry = item(entries, "block.properties");
    expect(entry.label).toBe("Block properties");
    expect(entry.shortcut).toBe(commandShortcutLabel("block.properties"));
    entry.onSelect?.(entry);
    expect(run).toHaveBeenCalled();

    inBlock = false;
    expect(outline(textMenuEntries(makeEditor(), point, null))).not.toContain(
      "block.properties",
    );
  });

  it("puts spelling suggestions first on a misspelled word", () => {
    setAiState({ text: true, vision: false });
    const order = outline(textMenuEntries(makeEditor(), point, SPELL));
    expect(order.slice(0, 6)).toEqual([
      "receive",
      "|",
      "Ignore all",
      "Add to dictionary",
      "|",
      "clipboard.cut",
    ]);
    expect(order[order.length - 1]).toBe("selection.delete");
  });

  it("builds the Format submenu from the registry, Clear formatting last", () => {
    const format = textMenuEntries(makeEditor(), point, null).find(
      (e) => e.type === "submenu" && e.id === "format",
    );
    if (format?.type !== "submenu") throw new Error("no Format submenu");
    expect(format.label).toBe("Format");
    expect(outline(format.items)).toEqual([
      "format.bold",
      "format.italic",
      "format.underline",
      "format.strike",
      "format.code",
      "format.highlight",
      "|",
      "format.clear",
    ]);
    for (const entry of format.items) {
      if (entry.type !== "item") continue;
      const id = entry.id as Parameters<typeof commandLabel>[0];
      expect(entry.label).toBe(commandLabel(id));
      expect(entry.icon).toBe(commandIcon(id));
    }
  });

  it("offers Ask AI once and Turn into as a submenu", () => {
    setAiState({ text: true, vision: false });
    const entries = textMenuEntries(makeEditor(), point, null);
    const submenus = entries.filter((e) => e.type === "submenu");
    expect(submenus.map((e) => (e as { label: string }).label)).toEqual(
      expect.arrayContaining([commandLabel("selection.askAi")]),
    );
    expect(
      entries.filter(
        (e) => e.type !== "separator" && /^Ask AI\b/.test(e.label ?? ""),
      ),
    ).toHaveLength(1);
    expect(
      entries.filter(
        (e) => e.type !== "separator" && /^Ask agent\b/.test(e.label ?? ""),
      ),
    ).toHaveLength(0);
  });
});

describe("tableMenuEntries", () => {
  it("has Ask AI only while text AI is on", () => {
    const hasAskAi = () =>
      tableMenuEntries(makeEditor(), null).some(
        (e) => e.type === "submenu" && e.id === "selection.askAi",
      );
    setAiState({ text: false, vision: true });
    expect(hasAskAi()).toBe(false);
    setAiState({ text: true, vision: false });
    expect(hasAskAi()).toBe(true);
  });
});

describe("emoji from the context menu", () => {
  it("opens the shared picker at the click point and toggles it closed", () => {
    const entry = item(
      textMenuEntries(makeEditor(), { x: 120, y: 80 }, null),
      "emoji.insert",
    );

    entry.onSelect?.(entry);
    const containers = document.querySelectorAll(".emoji-picker-container");
    expect(containers).toHaveLength(1);
    expect(document.querySelectorAll("emoji-picker")).toHaveLength(1);
    const box = containers[0] as HTMLElement;
    expect(box.style.left).toBe("120px");
    expect(box.style.top).toBe("80px");

    entry.onSelect?.(entry);
    expect(document.querySelectorAll(".emoji-picker-container")).toHaveLength(
      0,
    );
  });

  it("inserts the picked emoji through the editor", () => {
    const editor = makeEditor();
    const insertContent = jest.fn(() => ({ run: jest.fn() }));
    const chain = { focus: () => ({ insertContent }) };
    (editor as unknown as { chain: () => unknown }).chain = () => chain;

    const entry = item(
      textMenuEntries(editor, { x: 1, y: 1 }, null),
      "emoji.insert",
    );
    entry.onSelect?.(entry);
    document
      .querySelector("emoji-picker")
      ?.dispatchEvent(
        new CustomEvent("emoji-click", { detail: { unicode: "🙂" } }),
      );

    expect(insertContent).toHaveBeenCalledWith("🙂");
  });
});

describe("literal labels", () => {
  const menuSources = [
    "features/contextMenu.ts",
    "features/contextMenuSections.ts",
    "features/tableContextMenu.ts",
    "features/image/contextMenu.ts",
    "core/uiDomContextMenu.ts",
    "core/contextMenuClipboard.ts",
  ].map((rel) => ({
    rel,
    src: fs
      .readFileSync(path.join(__dirname, "../../../webview", rel), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, ""),
  }));

  it("never types the label of a registered command", () => {
    const labels = listEditorCommands()
      .filter((c) => c.surfaces.includes("context"))
      .map((c) => c.label);
    expect(labels.length).toBeGreaterThan(0);
    for (const { rel, src } of menuSources) {
      for (const label of labels) {
        expect({ rel, literal: src.includes(`"${label}"`) }).toEqual({
          rel,
          literal: false,
        });
      }
    }
  });
});
