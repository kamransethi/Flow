/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 20 to 22: consistent labels and shortcut metadata.
 * Pins the visible words so a later edit cannot drift them again.
 */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import {
  EDITOR_COMMAND_META,
  type EditorCommandId,
} from "../../../shared/editorCommandMeta";
import {
  commandLabel,
  commandShortcutLabel,
  registerEditorCommand,
} from "../../../webview/core/editorCommands";
import {
  createFloatingFormattingBar,
  createFormattingToolbar,
} from "../../../webview/BubbleMenuView";
import { setAiState } from "../../../webview/core/aiState";
import { deleteSelectionEntry } from "../../../webview/features/contextMenuSections";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(() => ({ close: jest.fn() })),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));

describe("AC21: shortcut metadata", () => {
  it.each([
    ["view.present", "⌘⇧⌥P", "Ctrl+Shift+Alt+P"],
    ["export.git", "⌘⌥G", "Ctrl+Alt+G"],
    ["heading.toggle4", "⌘⌥4", "Ctrl+Alt+4"],
    ["heading.toggle5", "⌘⌥5", "Ctrl+Alt+5"],
  ] as Array<[EditorCommandId, string, string]>)(
    "%s shows %s on macOS and %s elsewhere",
    (id, mac, other) => {
      expect(commandShortcutLabel(id, "mac")).toBe(mac);
      expect(commandShortcutLabel(id, "win")).toBe(other);
    },
  );
});

describe("AC22: labels", () => {
  it("block removal verbs read Turn into paragraph", () => {
    expect(commandLabel("codeBlock.remove")).toBe("Turn into paragraph");
    expect(commandLabel("alert.remove")).toBe("Turn into paragraph");
  });

  it("the two Deletes are told apart", () => {
    expect(commandLabel("block.delete")).toBe("Delete block");
    const editor = new Editor({
      extensions: [StarterKit],
      content: "<p>a</p>",
    });
    expect(deleteSelectionEntry(editor)).toMatchObject({
      label: "Delete selection",
    });
    editor.destroy();
    expect(
      EDITOR_COMMAND_META.some((meta) => (meta.label as string) === "Delete"),
    ).toBe(false);
  });

  it("the Properties side panel toggle is Document properties", () => {
    expect(commandLabel("view.toggleProperties")).toBe("Document properties");
    expect(commandLabel("block.properties")).toBe("Block properties");
  });
});

describe("AC20: link.edit reads Edit link on a link, Insert link otherwise", () => {
  let editor: Editor;
  let main: HTMLElement;
  let bar: HTMLElement;

  const linkButton = (root: HTMLElement): HTMLElement | null =>
    root.querySelector<HTMLElement>('[data-toolbar-item="link.edit"]');

  beforeEach(() => {
    document.body.innerHTML = "";
    setAiState({ text: false, vision: false });
    (window as unknown as { vscode: unknown }).vscode = {
      postMessage: jest.fn(),
    };
    [
      "export.git",
      "file.openAsText",
      "file.copyLink",
      "file.copyLinkAndOpen",
      "view.pageView",
      "view.present",
      "view.toggleProperties",
    ].forEach((id) =>
      registerEditorCommand({
        id: id as EditorCommandId,
        run: () => undefined,
      }),
    );
    editor = new Editor({
      element: document.body.appendChild(document.createElement("div")),
      extensions: [StarterKit, Highlight],
      content: '<p>Plain <a href="https://example.com">linked</a> text</p>',
    });
    const controller = createFloatingFormattingBar();
    act(() => controller.attach(editor));
    bar = controller.element;
    document.body.appendChild(bar);
    act(() => {
      main = createFormattingToolbar(editor);
      document.body.appendChild(main);
    });
  });

  afterEach(() => {
    act(() => editor.destroy());
    delete (window as unknown as { vscode?: unknown }).vscode;
  });

  it("toolbar button says Insert link away from a link", () => {
    act(() => {
      editor.commands.setTextSelection(2);
    });
    expect(linkButton(main)!.getAttribute("aria-label")).toBe("Insert link");
  });

  it("toolbar button says Edit link with the caret on a link", () => {
    act(() => {
      editor.commands.setTextSelection(9);
    });
    expect(linkButton(main)!.getAttribute("aria-label")).toBe("Edit link");
  });

  it("selection bar button says Edit link when the selection is a link", () => {
    act(() => {
      editor.commands.setTextSelection({ from: 8, to: 12 });
    });
    expect(linkButton(bar)!.getAttribute("aria-label")).toBe("Edit link");
    act(() => {
      editor.commands.setTextSelection({ from: 1, to: 4 });
    });
    expect(linkButton(bar)!.getAttribute("aria-label")).toBe("Insert link");
  });
});
