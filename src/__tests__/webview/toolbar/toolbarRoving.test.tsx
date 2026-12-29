/** @jest-environment jsdom */

/**
 * Spec 139, acceptance 1 to 5: the main toolbar is one tab stop with roving
 * focus. Black-box: only roles, tabindex, focus and keys are asserted.
 */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { registerEditorCommand } from "../../../webview/core/editorCommands";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";
import { createKeydownHandler } from "../../../webview/features/keyboardShortcuts";
import { setAiState } from "../../../webview/core/aiState";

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

let editor: Editor;
let toolbar: HTMLElement;
let keydown: (e: KeyboardEvent) => void;

function stub(id: Parameters<typeof registerEditorCommand>[0]["id"]): void {
  registerEditorCommand({ id, run: () => undefined });
}

const row = (): HTMLElement => toolbar.querySelector('[role="toolbar"]')!;

/** Every control a user can tab or arrow to, in DOM order. */
const controls = (): HTMLButtonElement[] =>
  Array.from(row().querySelectorAll<HTMLButtonElement>("button")).filter(
    (b) =>
      !b.disabled && !b.closest(".toolbar-probe") && !b.closest("[hidden]"),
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

/**
 * What a browser does for Enter on a focused button: keydown, then a click
 * (detail 0) unless the keydown was default-prevented.
 */
function pressEnter(el: HTMLElement): void {
  const event = press(el, "Enter");
  if (!event.defaultPrevented) act(() => el.click());
}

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
  ].forEach((id) => stub(id as Parameters<typeof stub>[0]));
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [StarterKit, Highlight],
    content: "<p>Hello world</p>",
  });
  act(() => {
    toolbar = createFormattingToolbar(editor);
    document.body.appendChild(toolbar);
  });
  keydown = createKeydownHandler({
    getEditor: () => editor,
    immediateUpdate: jest.fn(),
  });
  document.addEventListener("keydown", keydown);
});

afterEach(() => {
  document.removeEventListener("keydown", keydown);
  act(() => editor.destroy());
  delete (window as unknown as { vscode?: unknown }).vscode;
  jest.clearAllMocks();
});

describe("AC1: role and a single tab stop", () => {
  it("is a toolbar with an accessible name", () => {
    expect(row().getAttribute("role")).toBe("toolbar");
    expect(row().getAttribute("aria-label")).toBeTruthy();
  });

  it("has exactly one control with tabindex 0 and all others -1", () => {
    const stops = controls().filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toHaveLength(1);
    const others = controls().filter((b) => b !== stops[0]);
    expect(others.length).toBeGreaterThan(5);
    expect(others.every((b) => b.getAttribute("tabindex") === "-1")).toBe(true);
  });
});

describe("AC2: arrow keys, Home and End", () => {
  it("ArrowRight and ArrowLeft move to the next and previous control", () => {
    const all = controls();
    all[0].focus();
    press(active()!, "ArrowRight");
    expect(active()).toBe(all[1]);
    press(active()!, "ArrowRight");
    expect(active()).toBe(all[2]);
    press(active()!, "ArrowLeft");
    expect(active()).toBe(all[1]);
  });

  it("wraps from the last control to the first and back", () => {
    const all = controls();
    all[all.length - 1].focus();
    press(active()!, "ArrowRight");
    expect(active()).toBe(all[0]);
    press(active()!, "ArrowLeft");
    expect(active()).toBe(all[all.length - 1]);
  });

  it("Home and End go to the first and last control", () => {
    const all = controls();
    all[3].focus();
    press(active()!, "End");
    expect(active()).toBe(all[all.length - 1]);
    press(active()!, "Home");
    expect(active()).toBe(all[0]);
  });

  it("moves the single tab stop with the focus", () => {
    const all = controls();
    all[0].focus();
    press(active()!, "ArrowRight");
    press(active()!, "ArrowRight");
    const stops = controls().filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toEqual([all[2]]);
  });

  it("skips separators and never lands on a non-control", () => {
    const all = controls();
    all[0].focus();
    const visited: Element[] = [];
    for (let i = 0; i < all.length; i++) {
      press(active()!, "ArrowRight");
      visited.push(active()!);
    }
    expect(visited.every((el) => all.includes(el as HTMLButtonElement))).toBe(
      true,
    );
  });

  it("keeps the » overflow control last when it is shown", () => {
    const all = controls();
    const overflow = all.find((b) => b.dataset.toolbarItem === "more");
    if (overflow) expect(all[all.length - 1]).toBe(overflow);
  });
});

describe("AC3: dropdown controls", () => {
  const dropdown = (): HTMLButtonElement =>
    controls().find((b) => b.getAttribute("aria-haspopup") === "menu")!;

  it("ArrowDown opens the menu with focus on its first item", () => {
    const trigger = dropdown();
    expect(trigger).toBeDefined();
    trigger.focus();
    press(trigger, "ArrowDown");
    const menu = document.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    const first = menu!.querySelector('[role^="menuitem"]');
    expect(active()).toBe(first);
  });

  it("Enter opens the menu with focus on its first item", () => {
    const trigger = dropdown();
    trigger.focus();
    pressEnter(trigger);
    const menu = document.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(active()).toBe(menu!.querySelector('[role^="menuitem"]'));
  });

  it("Escape closes the menu and returns focus to the control", () => {
    const trigger = dropdown();
    trigger.focus();
    press(trigger, "ArrowDown");
    press(active()!, "Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(active()).toBe(trigger);
  });
});

describe("AC4: Tab leaves, re-entry lands on the last control", () => {
  it("does not trap Tab", () => {
    const all = controls();
    all[2].focus();
    const event = press(active()!, "Tab");
    expect(event.defaultPrevented).toBe(false);
    const shift = press(active()!, "Tab", { shiftKey: true });
    expect(shift.defaultPrevented).toBe(false);
  });

  it("keeps the last-focused control as the only tab stop after focus leaves", () => {
    const all = controls();
    all[0].focus();
    press(active()!, "ArrowRight");
    press(active()!, "ArrowRight");
    press(active()!, "ArrowRight");
    (document.activeElement as HTMLElement).blur();
    const stops = controls().filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toEqual([all[3]]);
  });

  it("Alt+F10 from the editor lands on the last-focused control", () => {
    const all = controls();
    all[0].focus();
    press(active()!, "ArrowRight");
    press(active()!, "ArrowRight");
    editor.view.dom.focus();
    press(editor.view.dom, "F10", { altKey: true });
    expect(active()).toBe(all[2]);
  });
});

describe("AC5: Escape returns to the document, selection intact", () => {
  it("moves focus into the editor and keeps the selection", async () => {
    editor.commands.setTextSelection({ from: 2, to: 7 });
    const before = { from: 2, to: 7 };
    const all = controls();
    all[1].focus();
    press(active()!, "Escape");
    await new Promise((r) => setTimeout(r, 50));
    expect(editor.view.dom.contains(active())).toBe(true);
    const { from, to } = editor.state.selection;
    expect({ from, to }).toEqual(before);
  });
});
