import {
  layoutMiniGraph,
  MINI_GRAPH_LABEL_MIN_WIDTH,
} from "../../../webview/home-panel/miniGraphLayout";

const size = { width: 276, height: 160 };

describe("layoutMiniGraph", () => {
  it("returns only the centre for 0 neighbours", () => {
    const layout = layoutMiniGraph({ count: 0, ...size });
    expect(layout.points).toEqual([]);
    expect(layout.centre).toEqual({ x: 138, y: 80 });
  });

  it("puts the single neighbour straight above the centre", () => {
    const { centre, points, radius } = layoutMiniGraph({ count: 1, ...size });
    expect(points).toHaveLength(1);
    expect(points[0].x).toBeCloseTo(centre.x);
    expect(points[0].y).toBeCloseTo(centre.y - radius);
  });

  it.each([5, 12])(
    "places %i neighbours on a circle at equal angles from -90 degrees",
    (count) => {
      const { centre, points, radius } = layoutMiniGraph({ count, ...size });
      expect(points).toHaveLength(count);
      points.forEach((p, i) => {
        expect(Math.hypot(p.x - centre.x, p.y - centre.y)).toBeCloseTo(radius);
        expect(p.angle).toBeCloseTo(-90 + (360 / count) * i);
        expect(p.index).toBe(i);
      });
    },
  );

  it("is deterministic", () => {
    expect(layoutMiniGraph({ count: 7, ...size })).toEqual(
      layoutMiniGraph({ count: 7, ...size }),
    );
  });

  it("scales the radius with the size", () => {
    const small = layoutMiniGraph({ count: 5, width: 200, height: 120 });
    const large = layoutMiniGraph({ count: 5, width: 400, height: 300 });
    expect(large.radius).toBeGreaterThan(small.radius);
  });

  it("hides labels under 240 px", () => {
    expect(MINI_GRAPH_LABEL_MIN_WIDTH).toBe(240);
    const narrow = layoutMiniGraph({ count: 3, width: 239, height: 160 });
    const wide = layoutMiniGraph({ count: 3, width: 240, height: 160 });
    expect(narrow.showLabels).toBe(false);
    expect(wide.showLabels).toBe(true);
  });
});
