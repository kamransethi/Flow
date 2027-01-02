/** Diagram viewer viewport maths (spec 170). */
import {
  MAX_SCALE,
  MIN_SCALE,
  clampScale,
  fitView,
  isWholeVisible,
  minimapRect,
  panBy,
  zoomAt,
  centerOn,
  type Size,
} from "../../../webview/text-diagram-workbench/viewportModel";

const content: Size = { width: 2000, height: 1000 };
const viewport: Size = { width: 800, height: 600 };

describe("clampScale", () => {
  it("keeps the scale within bounds", () => {
    expect(clampScale(0)).toBe(MIN_SCALE);
    expect(clampScale(100)).toBe(MAX_SCALE);
    expect(clampScale(1.5)).toBe(1.5);
    expect(clampScale(Number.NaN)).toBe(1);
  });
});

describe("fitView", () => {
  it("scales the content to fit and centres it", () => {
    const v = fitView(content, viewport);
    // Width limits: (800 - 2 * padding) / 2000.
    expect(v.scale).toBeCloseTo((800 - 48) / 2000);
    expect(v.x).toBeCloseTo((800 - 2000 * v.scale) / 2);
    expect(v.y).toBeCloseTo((600 - 1000 * v.scale) / 2);
  });

  it("never enlarges a small drawing past 100%", () => {
    const v = fitView({ width: 100, height: 50 }, viewport);
    expect(v.scale).toBe(1);
  });
});

describe("zoomAt", () => {
  it("keeps the point under the pointer fixed", () => {
    const start = { scale: 1, x: 0, y: 0 };
    const v = zoomAt(start, 2, { x: 400, y: 300 });
    expect(v.scale).toBe(2);
    // Content point (400,300) stays at screen (400,300).
    expect(v.x + 400 * v.scale).toBeCloseTo(400);
    expect(v.y + 300 * v.scale).toBeCloseTo(300);
  });

  it("respects the scale bounds", () => {
    const v = zoomAt({ scale: MAX_SCALE, x: 0, y: 0 }, 2, { x: 0, y: 0 });
    expect(v.scale).toBe(MAX_SCALE);
  });
});

describe("panBy / centerOn", () => {
  it("moves the content by the delta", () => {
    expect(panBy({ scale: 1, x: 10, y: 20 }, 5, -5)).toEqual({
      scale: 1,
      x: 15,
      y: 15,
    });
  });

  it("centres a content point in the viewport", () => {
    const v = centerOn({ scale: 2, x: 0, y: 0 }, { x: 100, y: 50 }, viewport);
    expect(v.x + 100 * 2).toBeCloseTo(400);
    expect(v.y + 50 * 2).toBeCloseTo(300);
  });
});

describe("minimapRect / isWholeVisible", () => {
  it("returns the visible area in content coordinates", () => {
    const r = minimapRect({ scale: 1, x: -500, y: -100 }, content, viewport);
    expect(r).toEqual({ x: 500, y: 100, width: 800, height: 600 });
  });

  it("clips the rectangle to the content", () => {
    const r = minimapRect({ scale: 1, x: 100, y: 0 }, content, viewport);
    expect(r.x).toBe(0);
    expect(r.width).toBe(700);
  });

  it("knows when the whole drawing is visible", () => {
    expect(isWholeVisible(fitView(content, viewport), content, viewport)).toBe(
      true,
    );
    expect(isWholeVisible({ scale: 1, x: 0, y: 0 }, content, viewport)).toBe(
      false,
    );
  });
});
