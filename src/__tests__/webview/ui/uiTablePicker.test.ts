/** @jest-environment jsdom */

/**
 * Grid-hover table picker (spec 127 L7, UX review 6.9 / E-18): the size model
 * and the DOM picker built on the shared popover.
 */

import {
  DEFAULT_TABLE_SIZE,
  TABLE_PICKER_GRID,
  describeTableSize,
  formatTableSize,
  isCellInSize,
  tableSizeFromKey,
} from "../../../webview/core/tablePickerModel";
import {
  openTablePicker,
  type TablePickerHandle,
} from "../../../webview/core/uiDomTablePicker";
import { showFloating } from "../../../webview/core/uiDomOverlays";

const key = (target: Element, k: string) =>
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }),
  );

describe("tablePickerModel", () => {
  it("has one default, 3 × 3, on an 8 × 8 grid", () => {
    expect(DEFAULT_TABLE_SIZE).toEqual({ rows: 3, cols: 3 });
    expect(TABLE_PICKER_GRID).toBe(8);
  });

  it("formats the readout as columns × rows and spells it out for screen readers", () => {
    expect(formatTableSize({ rows: 3, cols: 4 })).toBe("4 × 3");
    expect(describeTableSize({ rows: 3, cols: 4 })).toBe("4 columns by 3 rows");
    expect(describeTableSize({ rows: 1, cols: 1 })).toBe("1 column by 1 row");
  });

  it("highlights every cell up to the hovered row and column", () => {
    const size = { rows: 2, cols: 3 };
    expect(isCellInSize(1, 1, size)).toBe(true);
    expect(isCellInSize(2, 3, size)).toBe(true);
    expect(isCellInSize(3, 1, size)).toBe(false);
    expect(isCellInSize(1, 4, size)).toBe(false);
  });

  it("grows and shrinks with the arrow keys, clamped to the grid", () => {
    const s = { rows: 3, cols: 3 };
    expect(tableSizeFromKey(s, "ArrowRight")).toEqual({ rows: 3, cols: 4 });
    expect(tableSizeFromKey(s, "ArrowLeft")).toEqual({ rows: 3, cols: 2 });
    expect(tableSizeFromKey(s, "ArrowDown")).toEqual({ rows: 4, cols: 3 });
    expect(tableSizeFromKey(s, "ArrowUp")).toEqual({ rows: 2, cols: 3 });
    expect(tableSizeFromKey({ rows: 1, cols: 1 }, "ArrowUp")).toEqual({
      rows: 1,
      cols: 1,
    });
    expect(tableSizeFromKey({ rows: 8, cols: 8 }, "ArrowRight")).toEqual({
      rows: 8,
      cols: 8,
    });
    expect(tableSizeFromKey(s, "Home")).toEqual({ rows: 3, cols: 1 });
    expect(tableSizeFromKey(s, "End")).toEqual({ rows: 3, cols: 8 });
    expect(tableSizeFromKey(s, "PageUp")).toEqual({ rows: 1, cols: 3 });
    expect(tableSizeFromKey(s, "PageDown")).toEqual({ rows: 8, cols: 3 });
    expect(tableSizeFromKey(s, "a")).toBeNull();
  });
});

describe("openTablePicker (DOM)", () => {
  let handle: TablePickerHandle | null = null;
  let anchor: HTMLButtonElement;
  const onInsert = jest.fn();
  const onCustomSize = jest.fn();
  const onCancel = jest.fn();

  const cells = () =>
    Array.from(document.querySelectorAll<HTMLElement>(".ui-table-picker-cell"));
  const cell = (row: number, col: number) =>
    document.querySelector<HTMLElement>(
      `.ui-table-picker-cell[data-row="${row}"][data-col="${col}"]`,
    )!;
  const readout = () =>
    document.querySelector(".ui-table-picker-readout")?.textContent;
  const lit = () => cells().filter((c) => c.classList.contains("is-on"));

  beforeEach(() => {
    document.body.innerHTML = "";
    jest.clearAllMocks();
    anchor = document.body.appendChild(document.createElement("button"));
    handle = openTablePicker({ anchor, onInsert, onCustomSize, onCancel });
  });
  afterEach(() => {
    handle?.close();
    handle = null;
  });

  it("renders an 8 × 8 grid in a shared popover with the default 3 × 3 lit and focused", () => {
    const pop = document.querySelector(".ui-popover.ui-table-picker");
    expect(pop).not.toBeNull();
    expect(pop?.getAttribute("aria-label")).toBe("Insert table");
    expect(document.querySelector('[role="grid"]')).not.toBeNull();
    expect(document.querySelectorAll('[role="row"]')).toHaveLength(8);
    expect(cells()).toHaveLength(64);
    expect(cells().some((c) => c.querySelector(".codicon"))).toBe(false);
    expect(lit()).toHaveLength(9);
    expect(readout()).toBe("3 × 3");
    expect(document.activeElement).toBe(cell(3, 3));
    expect(anchor.getAttribute("aria-expanded")).toBe("true");
  });

  it("hovering a cell highlights rows × columns and updates the readout", () => {
    cell(3, 4).dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    expect(lit()).toHaveLength(12);
    expect(readout()).toBe("4 × 3");
    expect(handle?.size).toEqual({ rows: 3, cols: 4 });
    expect(cell(3, 4).getAttribute("aria-label")).toBe("4 columns by 3 rows");
  });

  it("clicking a cell inserts that size and closes", () => {
    cell(5, 2).click();
    expect(onInsert).toHaveBeenCalledWith({ rows: 5, cols: 2 });
    expect(onCancel).not.toHaveBeenCalled();
    expect(document.querySelector(".ui-table-picker")).toBeNull();
  });

  it("arrow keys move the highlight and focus; Enter inserts", () => {
    key(cell(3, 3), "ArrowRight");
    key(document.activeElement!, "ArrowDown");
    key(document.activeElement!, "ArrowDown");
    expect(readout()).toBe("4 × 5");
    expect(document.activeElement).toBe(cell(5, 4));
    expect(cell(5, 4).getAttribute("aria-selected")).toBe("true");
    key(document.activeElement!, "Enter");
    expect(onInsert).toHaveBeenCalledWith({ rows: 5, cols: 4 });
  });

  it("Enter right away inserts the default 3 × 3", () => {
    key(document.activeElement!, "Enter");
    expect(onInsert).toHaveBeenCalledWith({ rows: 3, cols: 3 });
  });

  it("Escape closes without inserting", () => {
    key(document.activeElement!, "Escape");
    expect(onInsert).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ui-table-picker")).toBeNull();
    expect(anchor.getAttribute("aria-expanded")).toBe("false");
  });

  it("Tab moves to Custom size…; tabbing past it closes the picker", () => {
    const custom = document.querySelector<HTMLElement>(
      ".ui-table-picker-custom",
    )!;
    key(cell(3, 3), "Tab");
    expect(document.querySelector(".ui-table-picker")).not.toBeNull();
    key(custom, "Tab");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ui-table-picker")).toBeNull();
  });

  it("focus() returns focus to the lit corner after something else took it", () => {
    anchor.focus();
    handle?.focus();
    expect(document.activeElement).toBe(cell(3, 3));
  });

  it("an outside press cancels", () => {
    document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ui-table-picker")).toBeNull();
  });

  it("“Custom size…” at the bottom closes the picker and asks for the dialog", () => {
    const custom = document.querySelector<HTMLButtonElement>(
      ".ui-table-picker-custom",
    )!;
    expect(custom.textContent).toBe("Custom size…");
    expect(custom.classList.contains("ui-menu-item")).toBe(true);
    custom.click();
    expect(onCustomSize).toHaveBeenCalledTimes(1);
    expect(onInsert).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(document.querySelector(".ui-table-picker")).toBeNull();
  });
});

describe("showFloating on a shared anchor", () => {
  it("closing the first float keeps the anchor name the second float set", () => {
    // jsdom has no global `CSS`; stub one that reports anchor-positioning support.
    const original = Object.getOwnPropertyDescriptor(globalThis, "CSS");
    Object.defineProperty(globalThis, "CSS", {
      configurable: true,
      value: { supports: () => true },
    });
    try {
      const trigger = document.body.appendChild(
        document.createElement("button"),
      );
      const menu = document.body.appendChild(document.createElement("div"));
      const picker = document.body.appendChild(document.createElement("div"));
      const disposeMenu = showFloating(menu, trigger);
      const disposePicker = showFloating(picker, trigger);
      const name = picker.style.getPropertyValue("position-anchor");
      disposeMenu();
      expect(trigger.style.getPropertyValue("anchor-name")).toBe(name);
      disposePicker();
      expect(trigger.style.getPropertyValue("anchor-name")).toBe("");
    } finally {
      if (original) Object.defineProperty(globalThis, "CSS", original);
      else Reflect.deleteProperty(globalThis, "CSS");
    }
  });
});
