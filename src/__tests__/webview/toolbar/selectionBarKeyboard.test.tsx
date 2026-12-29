/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 6 to 8: the selection bar is a roving-focus toolbar and
 * Alt+F10 cycles selection bar, main toolbar. Black-box: roles, tabindex,
 * focus and keys only.
 */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import {
  createFloatingFormattingBar,
  createFormattingToolbar,
} from "../../../webview/BubbleMenuView";
import { registerEditorCommand } from "../../../webview/core/editorCommands";
import { setAiState } from "../../../webview/core/aiState";
import { createKeydownHandler } from "../../../webview/features/keyboardShortcuts";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(() => ({ close: jest.fn() })),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({ type: "submenu", label: "Ask AI", items: [] }),
}));

type CommandId = Parameters<typeof registerEditorCommand>[0]["id"];

let editor: Editor;
let bar: HTMLElement;
let main: HTMLElement;
let keydown: (e: KeyboardEvent) => void;

const mainRow = (): HTMLElement => main.querySelector('[role="toolbar"]')!;

const buttons = (root: HTMLElement): HTMLButtonElement[] =>
  Array.from(root.querySelectorAll<HTMLButtonElement>("button")).filter(
    (b) => !b.disabled && !b.closest(".toolbar-probe"),
  );

function press(
  el: Element,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    el.dispatchEvent(event);
  });
  return event;
}

const altF10 = (): KeyboardEvent =>
  press(editor.view.dom, "F10", { altKey: true });

const active = (): Element | null => document.activeElement;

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
    registerEditorCommand({ id: id as CommandId, run: () => undefined }),
  );
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, Highlight],
    content: "<p>Hello world</p>",
  });
  const controller = createFloatingFormattingBar();
  act(() => controller.attach(editor));
  bar = controller.element;
  document.body.appendChild(bar);
  act(() => {
    main = createFormattingToolbar(editor);
    document.body.appendChild(main);
  });
  keydown = createKeydownHandler({
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
  });
  document.addEventListener("keydown", keydown);
  editor.view.dom.focus();
});

afterEach(() => {
  document.removeEventListener("keydown", keydown);
  act(() => editor.destroy());
  delete (window as unknown as { vscode?: unknown }).vscode;
  jest.clearAllMocks();
});

const selectWord = (): void => {
  act(() => {
    editor.commands.setTextSelection({ from: 1, to: 6 });
  });
};

describe("AC6: the selection bar roves like the main toolbar", () => {
  beforeEach(selectWord);

  it("is a named toolbar with exactly one tab stop", () => {
    expect(bar.getAttribute("role")).toBe("toolbar");
    expect(bar.getAttribute("aria-label")).toBeTruthy();
    const all = buttons(bar);
    expect(all.length).toBeGreaterThan(4);
    const stops = all.filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toHaveLength(1);
    expect(
      all.filter((b) => b !== stops[0]).every((b) => b.tabIndex === -1),
    ).toBe(true);
  });

  it("moves with ArrowRight, ArrowLeft, Home, End and wraps", () => {
    const all = buttons(bar);
    all[0].focus();
    press(active()!, "ArrowRight");
    expect(active()).toBe(all[1]);
    press(active()!, "ArrowLeft");
    press(active()!, "ArrowLeft");
    expect(active()).toBe(all[all.length - 1]);
    press(active()!, "Home");
    expect(active()).toBe(all[0]);
    press(active()!, "End");
    expect(active()).toBe(all[all.length - 1]);
    press(active()!, "ArrowRight");
    expect(active()).toBe(all[0]);
  });

  it("moves the single tab stop with the focus", () => {
    const all = buttons(bar);
    all[0].focus();
    press(active()!, "ArrowRight");
    const stops = all.filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toEqual([all[1]]);
  });
});

describe("AC7: Alt+F10 cycles the bars", () => {
  it("with a selection goes to the selection bar, then the main toolbar", () => {
    selectWord();
    const event = altF10();
    expect(event.defaultPrevented).toBe(true);
    expect(bar.contains(active())).toBe(true);
    expect(buttons(bar)[0]).toBe(active());

    press(active()!, "F10", { altKey: true });
    expect(mainRow().contains(active())).toBe(true);
  });

  it("with no selection goes straight to the main toolbar", () => {
    act(() => {
      editor.commands.setTextSelection(3);
    });
    altF10();
    expect(mainRow().contains(active())).toBe(true);
    expect(bar.contains(active())).toBe(false);
  });

  it("Escape in the selection bar returns to the document", async () => {
    selectWord();
    altF10();
    expect(bar.contains(active())).toBe(true);
    press(active()!, "Escape");
    await new Promise((r) => setTimeout(r, 50));
    expect(editor.view.dom.contains(active())).toBe(true);
  });
});

describe("AC8: the selection survives the trip into the bar", () => {
  it("keeps the same range while focus is in the selection bar", () => {
    selectWord();
    altF10();
    expect(bar.contains(active())).toBe(true);
    const { from, to } = editor.state.selection;
    expect({ from, to }).toEqual({ from: 1, to: 6 });
    press(active()!, "ArrowRight");
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });
});
