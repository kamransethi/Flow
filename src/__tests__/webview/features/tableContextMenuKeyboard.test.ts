/** @jest-environment jsdom */

/**
 * Spec 138 acceptance: keyboard model of the icon strip (AC5, AC6) and the
 * submenu open delay with aim tolerance (AC17). Real editor, real menu, only
 * DOM events in and DOM state out.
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

import type { Editor } from "@tiptap/core";
import { createTableContextMenu } from "../../../webview/features/tableContextMenu";
import {
  createTableEditor,
  cursorIn,
  rootItem,
  rootMenu,
  stripButtons,
} from "./tableMenuHarness";

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );

let editor: Editor;
let menu: ReturnType<typeof createTableContextMenu>;

beforeEach(() => {
  editor = createTableEditor();
  menu = createTableContextMenu(editor);
  cursorIn(editor, "B2");
  menu.show(10, 10);
});

afterEach(() => {
  menu.destroy();
  editor.destroy();
  document.body.innerHTML = "";
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("strip keyboard model (AC5)", () => {
  it("focuses inside the menu and moves with Left and Right, wrapping and skipping the divider", () => {
    const btns = stripButtons();
    expect(btns).toHaveLength(7);
    btns[0].focus();

    key(btns[0], "ArrowRight");
    expect(document.activeElement).toBe(btns[1]);
    btns[3].focus();
    key(btns[3], "ArrowRight");
    // The divider is not focusable: Right from the last insert goes to Delete row.
    expect(document.activeElement).toBe(btns[4]);
    btns[6].focus();
    key(btns[6], "ArrowRight");
    expect(document.activeElement).toBe(btns[0]);
    key(btns[0], "ArrowLeft");
    expect(document.activeElement).toBe(btns[6]);
    key(btns[4], "ArrowLeft");
    expect(document.activeElement).toBe(btns[3]);
  });

  it("Home and End go to the first and last strip button", () => {
    const btns = stripButtons();
    btns[2].focus();
    key(btns[2], "End");
    expect(document.activeElement).toBe(btns[6]);
    key(btns[6], "Home");
    expect(document.activeElement).toBe(btns[0]);
  });

  it("ArrowDown leaves the strip for Row, and ArrowUp from Row returns to the last strip button focused", () => {
    const btns = stripButtons();
    btns[5].focus();
    key(btns[5], "ArrowDown");
    expect(document.activeElement).toBe(rootItem("Row"));

    key(rootItem("Row"), "ArrowUp");
    expect(document.activeElement).toBe(btns[5]);
  });

  it("ArrowDown from Paste enters the strip", () => {
    rootItem("Paste").focus();
    key(rootItem("Paste"), "ArrowDown");
    expect(stripButtons()).toContain(document.activeElement);
  });
});

describe("closing from the keyboard (AC6)", () => {
  it("Escape closes the menu and puts the selection back in the cell", () => {
    stripButtons()[0].focus();
    key(stripButtons()[0], "Escape");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(editor.state.selection.$from.parent.textContent).toBe("B2");
  });

  it("Tab closes the menu and puts the selection back in the cell", () => {
    stripButtons()[2].focus();
    key(stripButtons()[2], "Tab");
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(editor.state.selection.$from.parent.textContent).toBe("B2");
  });
});

describe("submenu open delay and aim tolerance (AC17)", () => {
  const ITEM_H = 30;
  const MENU_W = 200;

  /** Lay the layers out with fixed rects so aim geometry is deterministic. */
  function stubLayout(): void {
    jest
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const rect = (x: number, y: number, w: number, h: number) =>
          ({
            x,
            y,
            left: x,
            top: y,
            width: w,
            height: h,
            right: x + w,
            bottom: y + h,
            toJSON: () => ({}),
          }) as DOMRect;
        const layer = this.matches('[role="menu"]')
          ? this
          : this.closest<HTMLElement>('[role="menu"]');
        if (!layer) return rect(0, 0, 0, 0);
        const isRoot = layer === rootMenu();
        const siblings = Array.from(layer.children);
        if (this === layer) {
          return isRoot
            ? rect(0, 0, MENU_W, siblings.length * ITEM_H)
            : rect(MENU_W + 2, 90, 200, 150);
        }
        const child = siblings.find((c) => c === this || c.contains(this))!;
        const i = siblings.indexOf(child);
        return isRoot
          ? rect(0, i * ITEM_H, MENU_W, ITEM_H)
          : rect(MENU_W + 2, 90 + i * ITEM_H, 200, ITEM_H);
      });
  }

  /** Move the pointer onto `el` at a point. */
  function pointerTo(el: Element, x: number, y: number): void {
    const init = { bubbles: true, clientX: x, clientY: y };
    el.dispatchEvent(new MouseEvent("mousemove", init));
    el.dispatchEvent(new MouseEvent("mouseover", init));
  }

  const openSubMenus = () =>
    Array.from(document.querySelectorAll<HTMLElement>('[role="menu"]')).filter(
      (m) => m !== rootMenu(),
    );
  const openLabels = () =>
    openSubMenus().map((m) => m.getAttribute("aria-label"));

  beforeEach(() => {
    jest.useFakeTimers();
    stubLayout();
  });

  it("opens a submenu on hover only after a delay between 150 and 300 ms", () => {
    const row = rootItem("Row");
    pointerTo(row, 100, 150);

    jest.advanceTimersByTime(100);
    expect(openSubMenus()).toHaveLength(0);

    jest.advanceTimersByTime(200);
    expect(openLabels()).toEqual(["Row"]);
  });

  it("does not swap submenus on a diagonal move toward the open submenu", () => {
    const row = rootItem("Row");
    pointerTo(row, 100, 150);
    jest.advanceTimersByTime(400);
    expect(openLabels()).toEqual(["Row"]);

    // Down and right, towards the submenu, crossing the Column item.
    const column = rootItem("Column");
    pointerTo(column, 160, 165);
    jest.advanceTimersByTime(400);

    expect(openLabels()).toEqual(["Row"]);
  });

  it("switches to another submenu when the pointer moves away from the open one, after the delay", () => {
    const row = rootItem("Row");
    pointerTo(row, 100, 150);
    jest.advanceTimersByTime(400);
    expect(openLabels()).toEqual(["Row"]);

    // Straight left and down, away from the submenu.
    const table = rootItem("Table");
    pointerTo(table, 5, 195);
    jest.advanceTimersByTime(100);
    expect(openLabels()).toEqual(["Row"]);

    jest.advanceTimersByTime(300);
    expect(openLabels()).toEqual(["Table"]);
  });

  it("opens a submenu immediately with the Right arrow key", () => {
    const column = rootItem("Column");
    column.focus();
    key(column, "ArrowRight");
    expect(openLabels()).toEqual(["Column"]);
  });
});
