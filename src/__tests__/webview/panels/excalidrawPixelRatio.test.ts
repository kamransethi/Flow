/**
 * Regression: drawing text looked pixelated when the panel opened and turned
 * sharp after any zoom. Excalidraw caches each element as a bitmap drawn at
 * the devicePixelRatio of the moment and only redraws it on a zoom, theme or
 * bound-text change, so a webview that reports DPR 1 on first paint and 2 a
 * moment later keeps stretched 1x bitmaps.
 */
jest.mock("@excalidraw/excalidraw", () => ({
  CaptureUpdateAction: { NEVER: "NEVER" },
}));

import {
  redrawAtCurrentPixelRatio,
  watchDevicePixelRatio,
} from "../../../webview/excalidraw-panel/pixelRatio";

type Listener = () => void;

function fakeWindow(initialDpr: number) {
  const queries: Array<{ query: string; listeners: Set<Listener> }> = [];
  const win = {
    devicePixelRatio: initialDpr,
    matchMedia(query: string) {
      const entry = { query, listeners: new Set<Listener>() };
      queries.push(entry);
      return {
        addEventListener: (_: string, fn: Listener) => entry.listeners.add(fn),
        removeEventListener: (_: string, fn: Listener) =>
          entry.listeners.delete(fn),
      };
    },
  };
  /** Change the DPR and fire the listeners of the query that no longer matches. */
  const setDpr = (dpr: number) => {
    const current = queries[queries.length - 1];
    win.devicePixelRatio = dpr;
    [...current.listeners].forEach((fn) => fn());
  };
  return { win: win as unknown as Window, queries, setDpr };
}

describe("watchDevicePixelRatio", () => {
  it("watches the current resolution", () => {
    const { win, queries } = fakeWindow(1);
    watchDevicePixelRatio(jest.fn(), win);
    expect(queries.map((q) => q.query)).toEqual(["(resolution: 1dppx)"]);
  });

  it("calls back on each change and re-arms for the new resolution", () => {
    const { win, queries, setDpr } = fakeWindow(1);
    const onChange = jest.fn();
    watchDevicePixelRatio(onChange, win);
    setDpr(2);
    setDpr(2.4);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(queries.map((q) => q.query)).toEqual([
      "(resolution: 1dppx)",
      "(resolution: 2dppx)",
      "(resolution: 2.4dppx)",
    ]);
  });

  it("does nothing where matchMedia is unavailable", () => {
    const dispose = watchDevicePixelRatio(jest.fn(), {
      devicePixelRatio: 2,
    } as unknown as Window);
    expect(() => dispose()).not.toThrow();
  });

  it("stops listening once disposed", () => {
    const { win, queries, setDpr } = fakeWindow(1);
    const onChange = jest.fn();
    const dispose = watchDevicePixelRatio(onChange, win);
    setDpr(2);
    dispose();
    expect(queries.every((q) => q.listeners.size === 0)).toBe(true);
  });
});

describe("redrawAtCurrentPixelRatio", () => {
  it("re-passes cloned elements so every cached bitmap misses, outside undo", () => {
    const elements = [
      { id: "a", version: 3 },
      { id: "b", version: 1 },
    ];
    const api = {
      getSceneElementsIncludingDeleted: () => elements,
      updateScene: jest.fn(),
    };
    redrawAtCurrentPixelRatio(api as never);
    const arg = api.updateScene.mock.calls[0][0];
    expect(arg.captureUpdate).toBe("NEVER");
    expect(arg.elements).toEqual(elements);
    arg.elements.forEach((el: unknown, i: number) =>
      expect(el).not.toBe(elements[i]),
    );
  });
});
