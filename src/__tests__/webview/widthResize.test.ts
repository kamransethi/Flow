/** @jest-environment jsdom */

import {
  RESIZE_KEY_STEP,
  RESIZE_MIN_WIDTH,
  attachWidthResize,
  clampResizeWidth,
  columnMaxWidth,
  keyResizeDelta,
  widthAfterDrag,
} from "../../webview/utils/widthResize";

describe("width math", () => {
  it("clamps to the minimum and to the max", () => {
    expect(clampResizeWidth(10, 800)).toBe(RESIZE_MIN_WIDTH);
    expect(clampResizeWidth(5000, 800)).toBe(800);
    expect(clampResizeWidth(400, 800)).toBe(400);
  });

  it("never returns below min when max is smaller than min", () => {
    expect(clampResizeWidth(300, 50)).toBe(RESIZE_MIN_WIDTH);
    expect(clampResizeWidth(Number.NaN, 800)).toBe(RESIZE_MIN_WIDTH);
  });

  it("adds the drag delta then clamps", () => {
    expect(widthAfterDrag(300, 50, 800)).toBe(350);
    expect(widthAfterDrag(300, -500, 800)).toBe(RESIZE_MIN_WIDTH);
    expect(widthAfterDrag(300, 900, 800)).toBe(800);
  });

  it("maps arrow keys to steps, Shift to a larger step", () => {
    expect(keyResizeDelta("ArrowRight", false)).toBe(RESIZE_KEY_STEP);
    expect(keyResizeDelta("ArrowLeft", false)).toBe(-RESIZE_KEY_STEP);
    expect(keyResizeDelta("ArrowUp", false)).toBe(RESIZE_KEY_STEP);
    expect(keyResizeDelta("ArrowDown", false)).toBe(-RESIZE_KEY_STEP);
    expect(keyResizeDelta("ArrowRight", true)).toBeGreaterThan(RESIZE_KEY_STEP);
    expect(keyResizeDelta("a", false)).toBeNull();
  });
});

describe("attachWidthResize", () => {
  function setup(width = 300, max = 800) {
    const target = document.createElement("div");
    document.body.appendChild(target);
    Object.defineProperty(target, "clientWidth", { value: width });
    const onResize = jest.fn();
    const res = attachWidthResize({
      target,
      label: "Resize drawing",
      getMaxWidth: () => max,
      onResize,
    });
    return { target, onResize, ...res };
  }
  const mouse = (type: string, clientX: number) =>
    new MouseEvent(type, { clientX, bubbles: true, cancelable: true });

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("adds a focusable, labelled handle", () => {
    const { handle, target } = setup();
    expect(handle.parentElement).toBe(target);
    expect(handle.tabIndex).toBe(0);
    expect(handle.getAttribute("aria-label")).toBe("Resize drawing");
  });

  it("resizes on drag, clamped, and stops after mouseup", () => {
    const { handle, onResize } = setup(300, 400);
    handle.dispatchEvent(mouse("mousedown", 100));
    document.dispatchEvent(mouse("mousemove", 150));
    expect(onResize).toHaveBeenLastCalledWith(350);
    document.dispatchEvent(mouse("mousemove", 900));
    expect(onResize).toHaveBeenLastCalledWith(400);
    document.dispatchEvent(mouse("mouseup", 900));
    onResize.mockClear();
    document.dispatchEvent(mouse("mousemove", 120));
    expect(onResize).not.toHaveBeenCalled();
  });

  it("does not let mousedown or dblclick reach the card", () => {
    const { handle, target } = setup();
    const seen = jest.fn();
    target.addEventListener("mousedown", seen);
    target.addEventListener("dblclick", seen);
    handle.dispatchEvent(mouse("mousedown", 0));
    handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(seen).not.toHaveBeenCalled();
  });

  it("resizes with arrow keys and clamps at the minimum", () => {
    const { handle, onResize } = setup(300, 800);
    handle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(onResize).toHaveBeenLastCalledWith(300 + RESIZE_KEY_STEP);
    for (let i = 0; i < 40; i++) {
      handle.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }),
      );
    }
    expect(onResize).toHaveBeenLastCalledWith(RESIZE_MIN_WIDTH);
    expect(handle.getAttribute("aria-valuenow")).toBe(String(RESIZE_MIN_WIDTH));
  });

  it("dispose removes the handle and listeners, even mid-drag, twice safely", () => {
    const { handle, onResize, dispose, target } = setup();
    handle.dispatchEvent(mouse("mousedown", 0));
    dispose();
    dispose();
    expect(target.contains(handle)).toBe(false);
    document.dispatchEvent(mouse("mousemove", 50));
    expect(onResize).not.toHaveBeenCalled();
  });
});

describe("columnMaxWidth", () => {
  const rect = (el: Element, width: number) =>
    Object.defineProperty(el, "getBoundingClientRect", {
      value: () => ({ width }),
      configurable: true,
    });

  it("bounds by the editor column, not by a parent that hugs the target", () => {
    const column = document.createElement("div");
    column.className = "ProseMirror";
    Object.defineProperty(column, "clientWidth", { value: 1000 });
    column.style.paddingLeft = "40px";
    column.style.paddingRight = "40px";
    const block = document.createElement("div");
    block.className = "drawing-block-wrapper";
    const target = document.createElement("div");
    block.appendChild(target);
    column.appendChild(block);
    document.body.appendChild(column);
    rect(block, 340); // card = preview + 40px of chrome
    rect(target, 300);
    // 1000 - 80 padding - 40 chrome
    expect(columnMaxWidth(target)).toBe(880);
    // Shrinking the target (and the hugging block with it) keeps the bound.
    rect(block, 160);
    rect(target, 120);
    expect(columnMaxWidth(target)).toBe(880);
    column.remove();
  });

  it("is unbounded when there is no editor column", () => {
    const target = document.createElement("div");
    document.body.appendChild(target);
    expect(columnMaxWidth(target)).toBe(Infinity);
    target.remove();
  });
});
