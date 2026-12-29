/** @jest-environment jsdom */

import { act } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { openBlockMenu } from "../../../webview/core/blockMenu";
import { setAiState } from "../../../webview/core/aiState";
import {
  commandLabel,
  runEditorCommand,
} from "../../../webview/core/editorCommands";
import { emitExtensionEvent } from "../../../webview/core/extensionEventBus";
import { createFormattingToolbar } from "../../../webview/BubbleMenuView";

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const closeBlockMenu = jest.fn();
jest.mock("../../../webview/core/blockMenu", () => ({
  openBlockMenu: jest.fn(() => ({ close: closeBlockMenu })),
}));
jest.mock("../../../webview/features/aiPromptsLoader", () => ({
  getCachedAiPrompts: () => [],
}));
jest.mock("../../../webview/features/contextMenuSections", () => ({
  askAiEntry: () => ({ type: "submenu", label: "Ask AI", items: [] }),
}));

/**
 * Probe widths: icon buttons 28 px, Paragraph 118, + Insert 70 (40 without
 * its label), Ask AI 80 (34). jsdom has no CSS, so gaps are 0. With AI off
 * the row needs 860 px: 748 on the left and 112 for the right cluster.
 */
const WIDTHS: Record<string, number> = {
  paragraph: 118,
  insert: 70,
  askAi: 80,
};
const ICON_WIDTHS: Record<string, number> = { insert: 40, askAi: 34 };
let rowWidth = 2000;
const resizeCallbacks: Array<() => void> = [];
const original = {
  clientWidth: Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "clientWidth",
  ),
  rect: Element.prototype.getBoundingClientRect,
};

function rect(width: number): DOMRect {
  return {
    width,
    height: 28,
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: width,
    bottom: 28,
    toJSON: () => ({}),
  };
}

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains("toolbar-row") ? rowWidth : 0;
    },
  });
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const el = this as HTMLElement;
    const id = el.dataset?.probeItem;
    if (!id) return rect(0);
    const icon = el.dataset.probeState === "icon";
    return rect((icon ? ICON_WIDTHS[id] : WIDTHS[id]) ?? 28);
  };
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver =
    class {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb);
      }
      observe(): void {}
      disconnect(): void {}
    };
  jest
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 0;
    });
});

afterAll(() => {
  if (original.clientWidth) {
    Object.defineProperty(
      HTMLElement.prototype,
      "clientWidth",
      original.clientWidth,
    );
  }
  Element.prototype.getBoundingClientRect = original.rect;
  jest.restoreAllMocks();
});

let editor: Editor;
let toolbar: HTMLElement;

function mount(width: number, content = "<p>Hello</p>"): HTMLElement {
  rowWidth = width;
  document.body.innerHTML = "";
  editor = new Editor({
    element: document.body.appendChild(document.createElement("div")),
    extensions: [
      StarterKit,
      Highlight,
      Table,
      TableRow,
      TableHeader,
      TableCell,
    ],
    content,
  });
  act(() => {
    toolbar = createFormattingToolbar(editor);
    document.body.appendChild(toolbar);
  });
  return toolbar;
}

function resize(width: number): void {
  rowWidth = width;
  act(() => resizeCallbacks.forEach((cb) => cb()));
}

const visible = (): string[] =>
  Array.from(
    toolbar.querySelectorAll<HTMLElement>(".toolbar-row [data-toolbar-item]"),
  ).map((b) => b.dataset.toolbarItem ?? "");

const has = (id: string) => visible().includes(id);
const overflow = () =>
  toolbar.querySelector<HTMLButtonElement>('[data-toolbar-item="overflow"]');

function openOverflow(): void {
  act(() => overflow()!.click());
}

const menuText = (selector: string): string[] =>
  Array.from(document.querySelectorAll(`[role="menu"] ${selector}`)).map(
    (el) => el.textContent ?? "",
  );

beforeEach(() => {
  setAiState({ text: false, vision: false });
  resizeCallbacks.length = 0;
});

afterEach(() => {
  act(() => editor.destroy());
  jest.clearAllMocks();
});

describe("toolbar overflow (spec 124)", () => {
  it("shows every item and no » when the row is wide enough", () => {
    mount(920);
    expect(overflow()).toBeNull();
    expect(toolbar.querySelector(".toolbar-probe")).toBeNull();
    expect(
      toolbar.querySelector('[data-toolbar-item="insert"] .ui-button-label'),
    ).not.toBeNull();
  });

  it("drops the + Insert label before hiding anything", () => {
    mount(887);
    expect(overflow()).toBeNull();
    expect(
      toolbar.querySelector('[data-toolbar-item="insert"] .ui-button-label'),
    ).toBeNull();
  });

  it("hides items one at a time in rank order", () => {
    // » costs what Present frees, so the first step that fits hides Export too.
    mount(857);
    expect(has("view.present")).toBe(false);
    expect(has("export")).toBe(false);
    expect(has("file.openAsText")).toBe(true);
    resize(829);
    expect(has("file.openAsText")).toBe(false);
    expect(has("file.copyLink")).toBe(true);
  });

  it("keeps the never-hide set at any width", () => {
    mount(100);
    for (const id of [
      "save",
      "paragraph",
      "format.bold",
      "format.italic",
      "link.edit",
      "list.bullet",
      "list.ordered",
      "view.toggleProperties",
      "overflow",
      "more",
    ]) {
      expect(has(id)).toBe(true);
    }
    expect(has("insert")).toBe(false);
    expect(has("table")).toBe(false);
  });

  it("keeps Table visible while the cursor is in a table", () => {
    mount(
      100,
      "<p>Out</p><table><tr><th><p>A</p></th></tr><tr><td><p>1</p></td></tr></table>",
    );
    act(() => {
      editor.commands.setTextSelection(2);
    });
    expect(has("table")).toBe(false);
    act(() => {
      editor.commands.setTextSelection(9);
    });
    expect(editor.isActive("table")).toBe(true);
    expect(has("table")).toBe(true);
  });

  it("lists hidden items in toolbar order under their group, with menus inline", () => {
    mount(728);
    openOverflow();
    expect(menuText(".ui-menu-label")).toEqual([
      "Export",
      "History",
      "Blocks",
      "View",
    ]);
    expect(menuText(".ui-menu-text")).toEqual([
      commandLabel("export.word"),
      commandLabel("export.pdf"),
      commandLabel("history.redo"),
      commandLabel("codeBlock.plaintext"),
      commandLabel("file.openAsText"),
      commandLabel("file.copyLink"),
      commandLabel("view.pageView"),
      commandLabel("view.present"),
    ]);
    const redo = Array.from(
      document.querySelectorAll('[role="menu"] .ui-menu-item'),
    ).find((el) => el.textContent?.includes(commandLabel("history.redo")));
    expect(redo?.querySelector(".ui-menu-shortcut")?.textContent).toMatch(/Z/);
  });

  it("opens the block menu anchored to » and closes it on toolbar:close-all", () => {
    mount(100);
    openOverflow();
    const insert = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((el) => el.textContent === "Insert block…")!;
    act(() => insert.click());
    expect(openBlockMenu).toHaveBeenCalledWith(
      expect.objectContaining({ anchor: overflow() }),
    );
    act(() => emitExtensionEvent("toolbar:close-all"));
    expect(closeBlockMenu).toHaveBeenCalledTimes(1);
  });

  it("opens the colour picker from » and closes it on toolbar:close-all", () => {
    mount(100);
    openOverflow();
    const colour = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((el) => el.textContent === `${commandLabel("format.colour")}…`)!;
    act(() => colour.click());
    expect(document.querySelector(".toolbar-color-menu")).not.toBeNull();
    act(() => emitExtensionEvent("toolbar:close-all"));
    expect(document.querySelector(".toolbar-color-menu")).toBeNull();
  });

  it("answers format.colour from » while Colour is hidden", () => {
    mount(100);
    expect(has("colour")).toBe(false);
    act(() => runEditorCommand("format.colour", editor));
    expect(document.querySelector(".toolbar-color-menu")).not.toBeNull();
  });

  it("does not add hidden items to the ⋯ menu", () => {
    mount(728);
    act(() =>
      toolbar.querySelector<HTMLButtonElement>(".aux-more-trigger")!.click(),
    );
    const labels = menuText(".ui-menu-text");
    expect(labels).not.toContain(commandLabel("export.word"));
    expect(labels).not.toContain(commandLabel("view.present"));
  });

  it("does not move items when the block type or dirty state changes", () => {
    mount(728);
    const before = visible();
    act(() => {
      editor.commands.setTextSelection(2);
      editor.commands.toggleHeading({ level: 1 });
    });
    window.__docDirty = true;
    act(() => emitExtensionEvent("documentDirtyChange", {}));
    expect(visible()).toEqual(before);
    window.__docDirty = false;
  });

  it("re-plans on resize and brings items back only with 8 px to spare", () => {
    mount(829);
    expect(has("file.openAsText")).toBe(false);
    resize(830);
    expect(has("file.openAsText")).toBe(false);
    resize(837);
    expect(has("file.openAsText")).toBe(false);
    resize(838);
    expect(has("file.openAsText")).toBe(true);
  });

  it("re-measures when the AI switch turns Ask AI on", () => {
    mount(916);
    expect(overflow()).toBeNull();
    act(() => setAiState({ text: true, vision: false }));
    expect(has("askAi")).toBe(true);
    expect(overflow()).not.toBeNull();
    expect(
      toolbar.querySelector('[data-toolbar-item="askAi"] .ui-button-label'),
    ).toBeNull();
  });
});
