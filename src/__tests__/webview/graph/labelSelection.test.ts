/**
 * Spec 143 AC2/AC3: one pure label-selection function shared by the 2D and 3D
 * canvases. Contract the implementation must provide, in
 * `webview/graph-panel/foam/lib/label-selection.ts`:
 *
 *   selectLabels({ mode, zoom, focusIds, neighborIds, nodes }) => Set<string>
 *
 * `nodes` carry the label's screen box (x, y = top-left, width, height) and
 * the node's degree. The result is the ids that get a label.
 */
import * as fs from "fs";
import * as path from "path";
import {
  selectLabels,
  type LabelCandidate,
} from "../../../webview/graph-panel/foam/lib/label-selection";

const box = (
  id: string,
  degree: number,
  x: number,
  y = 0,
  size = { width: 40, height: 12 },
): LabelCandidate => ({ id, degree, x, y, ...size });

const none = new Set<string>();
const ids = (s: Set<string>) => [...s].sort();

/** a, b, c far apart: no label overlaps another. */
const spread = [box("a", 3, 0), box("b", 2, 200), box("c", 1, 400)];

describe("selectLabels: modes", () => {
  it("hover: nothing is labelled while nothing is hovered or selected", () => {
    const out = selectLabels({
      mode: "hover",
      zoom: 1,
      focusIds: none,
      neighborIds: none,
      nodes: spread,
    });
    expect(out.size).toBe(0);
  });

  it("hover: labels the focused node and its neighbours only", () => {
    const out = selectLabels({
      mode: "hover",
      zoom: 1,
      focusIds: new Set(["a"]),
      neighborIds: new Set(["b"]),
      nodes: spread,
    });
    expect(ids(out)).toEqual(["a", "b"]);
  });

  it("hover: a selected node (in focusIds) is labelled at any zoom", () => {
    const out = selectLabels({
      mode: "hover",
      zoom: 0.05,
      focusIds: new Set(["c"]),
      neighborIds: none,
      nodes: spread,
    });
    expect(ids(out)).toEqual(["c"]);
  });

  it("always: every node is a candidate, at any zoom", () => {
    const out = selectLabels({
      mode: "always",
      zoom: 0.05,
      focusIds: none,
      neighborIds: none,
      nodes: spread,
    });
    expect(ids(out)).toEqual(["a", "b", "c"]);
  });

  it("zoom: no labels when zoomed far out, all of them when zoomed far in", () => {
    const far = selectLabels({
      mode: "zoom",
      zoom: 0.05,
      focusIds: none,
      neighborIds: none,
      nodes: spread,
    });
    expect(far.size).toBe(0);
    const near = selectLabels({
      mode: "zoom",
      zoom: 20,
      focusIds: none,
      neighborIds: none,
      nodes: spread,
    });
    expect(ids(near)).toEqual(["a", "b", "c"]);
  });

  it("zoom: a focused node is labelled even when zoomed far out", () => {
    const out = selectLabels({
      mode: "zoom",
      zoom: 0.05,
      focusIds: new Set(["b"]),
      neighborIds: none,
      nodes: spread,
    });
    expect(out.has("b")).toBe(true);
  });

  it("handles an empty node list", () => {
    expect(
      selectLabels({
        mode: "always",
        zoom: 1,
        focusIds: none,
        neighborIds: none,
        nodes: [],
      }).size,
    ).toBe(0);
  });
});

describe("selectLabels: collision culling by degree", () => {
  const always = (nodes: LabelCandidate[], focus: string[] = []) =>
    selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: new Set(focus),
      neighborIds: none,
      nodes,
    });

  it("drops the lower-degree label of two overlapping ones", () => {
    const out = always([box("low", 1, 10), box("hub", 9, 30)]);
    expect(ids(out)).toEqual(["hub"]);
  });

  it("is independent of input order", () => {
    const nodes = [box("low", 1, 10), box("hub", 9, 30), box("far", 2, 300)];
    expect(ids(always(nodes))).toEqual(ids(always([...nodes].reverse())));
  });

  it("breaks degree ties by id so the result is deterministic", () => {
    const one = always([box("b", 4, 10), box("a", 4, 30)]);
    const two = always([box("a", 4, 30), box("b", 4, 10)]);
    expect(ids(one)).toEqual(["a"]);
    expect(ids(two)).toEqual(["a"]);
  });

  it("is greedy: a dropped label does not block the next one", () => {
    // a overlaps b, b overlaps c, a does not overlap c. b loses to a, so c survives.
    const out = always([box("a", 5, 0), box("b", 4, 30), box("c", 3, 60)]);
    expect(ids(out)).toEqual(["a", "c"]);
  });

  it("labels that merely touch do not collide", () => {
    const out = always([box("a", 2, 0), box("b", 1, 40)]);
    expect(ids(out)).toEqual(["a", "b"]);
  });

  it("never drops a focused node, even against a higher-degree neighbour", () => {
    const out = always([box("hub", 9, 20), box("picked", 1, 30)], ["picked"]);
    expect(out.has("picked")).toBe(true);
  });

  it("culls labels that would cover an avoided box, but keeps focused labels", () => {
    const out = selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: new Set(["focused"]),
      neighborIds: none,
      nodes: [
        box("free", 1, 300),
        box("covered", 1, 10),
        box("focused", 1, 10),
      ],
      avoid: [{ x: 0, y: 0, width: 60, height: 20 }],
    });
    expect(out.has("free")).toBe(true);
    expect(out.has("covered")).toBe(false);
    expect(out.has("focused")).toBe(true);
  });

  it("tries alternate boxes when the primary box collides and reports placements", () => {
    const pickedBoxes = new Map<
      string,
      { x: number; y: number; width: number; height: number }
    >();
    const out = selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: none,
      neighborIds: none,
      nodes: [
        box("first", 2, 0),
        {
          ...box("second", 1, 0),
          boxes: [
            { x: 0, y: 0, width: 40, height: 12 },
            { x: 0, y: 40, width: 40, height: 12 },
          ],
        },
      ],
      pickedBoxes,
    });
    expect(ids(out)).toEqual(["first", "second"]);
    expect(pickedBoxes.get("first")).toMatchObject({ x: 0, y: 0 });
    expect(pickedBoxes.get("second")).toMatchObject({ x: 0, y: 40 });
  });

  it("uses an explicit kind rank over the default tag priority", () => {
    const out = selectLabels({
      mode: "always",
      zoom: 1,
      focusIds: none,
      neighborIds: none,
      nodes: [
        { ...box("tag", 1, 0), tag: true },
        { ...box("note", 1, 10), kindRank: 3 },
      ],
    });
    expect(ids(out)).toEqual(["note"]);
  });

  it("culls at ~3k nodes without blowing up", () => {
    const nodes: LabelCandidate[] = [];
    for (let i = 0; i < 3000; i++) {
      nodes.push(box(`n${i}`, i % 17, (i % 60) * 25, Math.floor(i / 60) * 10));
    }
    const start = Date.now();
    const out = always(nodes);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(out.size).toBeGreaterThan(0);
    expect(out.size).toBeLessThan(nodes.length);
  });
});

describe("one strategy for 2D and 3D (AC3)", () => {
  const read = (rel: string) =>
    fs.readFileSync(
      path.resolve(__dirname, "../../../webview/graph-panel/foam", rel),
      "utf8",
    );

  it.each(["lib/graph-2d-labels.ts", "lib/graph-3d-labels.ts"])(
    "%s labels through selectLabels",
    (file) => {
      const source = read(file);
      expect(source).toMatch(/selectLabels/);
      expect(source).toMatch(/label-selection/);
    },
  );
});
