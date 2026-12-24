import {
  clampPreRenderPages,
  extendPreRendering,
  lookAheadFor,
  type RenderingQueueLike,
} from "../../../webview/pdf-panel/preRender";

type View = { id: number; finished: boolean };

function makeQueue(baseResult: View | null = null): RenderingQueueLike {
  return {
    getHighestPriority: () => baseResult,
    isViewFinished: (v) => (v as View).finished,
  };
}

const pages = (n: number, finished: number[] = []) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    finished: finished.includes(i + 1),
  }));

const visibleOf = (views: View[], ids: number[]) => ({
  first: { id: ids[0] },
  last: { id: ids.at(-1)! },
  views: ids.map((id) => ({ view: views[id - 1] })),
});

describe("clampPreRenderPages", () => {
  it.each([
    [3, 3],
    [0, 1],
    [-5, 1],
    [99, 8],
    [2.7, 2],
    ["4", 4],
    [undefined, 1],
    [Number.NaN, 1],
  ])("%p -> %p", (input, expected) => {
    expect(clampPreRenderPages(input)).toBe(expected);
  });
});

describe("lookAheadFor", () => {
  it("allows the request when it fits in pdf.js's page cache", () => {
    expect(lookAheadFor(3, 2)).toBe(3);
  });

  it("caps the look-ahead so pre-rendered pages are never evicted and redrawn", () => {
    // Cache is 10 pages: 2 visible + 7 ahead + 1 spare.
    expect(lookAheadFor(8, 2)).toBe(7);
  });

  it("grows with pdf.js's cache when many pages are visible", () => {
    // 6 visible -> cache max(10, 13) = 13 -> 6 ahead.
    expect(lookAheadFor(8, 6)).toBe(6);
  });
});

describe("extendPreRendering", () => {
  it("keeps pdf.js's own choice while it has one", () => {
    const views = pages(10);
    const queue = makeQueue(views[0]);
    extendPreRendering(queue, () => 5);
    expect(queue.getHighestPriority(visibleOf(views, [1]), views, true)).toBe(
      views[0],
    );
  });

  it("returns the next unrendered page within N pages when scrolling down", () => {
    const views = pages(10, [1, 2, 3]);
    const queue = makeQueue();
    extendPreRendering(queue, () => 3);
    const next = queue.getHighestPriority(visibleOf(views, [1]), views, true);
    expect(next).toBe(views[3]); // page 4
  });

  it("stops once N pages ahead are drawn", () => {
    const views = pages(10, [1, 2, 3, 4]);
    const queue = makeQueue();
    extendPreRendering(queue, () => 3);
    expect(
      queue.getHighestPriority(visibleOf(views, [1]), views, true),
    ).toBeNull();
  });

  it("looks backwards when scrolling up", () => {
    const views = pages(10, [6, 7, 8]);
    const queue = makeQueue();
    extendPreRendering(queue, () => 3);
    const next = queue.getHighestPriority(visibleOf(views, [8]), views, false);
    expect(next).toBe(views[4]); // page 5
  });

  it("does not run past the first or last page", () => {
    const views = pages(3, [1, 2, 3]);
    const queue = makeQueue();
    extendPreRendering(queue, () => 8);
    expect(
      queue.getHighestPriority(visibleOf(views, [3]), views, true),
    ).toBeNull();
    expect(
      queue.getHighestPriority(visibleOf(views, [1]), views, false),
    ).toBeNull();
  });

  it("reads the setting on every call so changes apply immediately", () => {
    const views = pages(10, [1, 2]);
    const queue = makeQueue();
    let ahead = 1;
    extendPreRendering(queue, () => ahead);
    expect(
      queue.getHighestPriority(visibleOf(views, [1]), views, true),
    ).toBeNull();
    ahead = 4;
    expect(queue.getHighestPriority(visibleOf(views, [1]), views, true)).toBe(
      views[2],
    );
  });
});
