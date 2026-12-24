import { rgb } from "d3-color";
import {
  computeNodeVal,
  computeNodeRadius,
  dashedRingGeometry,
  NODE_DEGREE_CEILING,
  nodeRadiusForDegree,
  ringSpriteDiameter,
  resolveSolidColor,
  unitVectorFrom,
  computeOrbitPosition,
  distanceBetween,
  pointAlongDirection,
  computeBoundsCenter,
  computeBoundsRadius,
  computeBoundsRadiusWithSizes,
  subtractVec3,
  addVec3,
  computeFitDistance,
  ndcToScreen,
  crossProduct,
  computeViewNormal,
  orientTowardReference,
} from "../../../webview/graph-panel/foam/lib/graph-canvas-3d-utils";

describe("computeNodeVal", () => {
  it("grows with neighbor count", () => {
    expect(computeNodeVal(30, 1)).toBeGreaterThan(computeNodeVal(0, 1));
  });

  it("scales with the multiplier", () => {
    expect(computeNodeVal(10, 2)).toBeGreaterThan(computeNodeVal(10, 1));
  });

  it("clamps neighbor count above the domain ceiling", () => {
    expect(computeNodeVal(1000, 1)).toBeCloseTo(
      computeNodeVal(NODE_DEGREE_CEILING, 1),
      5,
    );
  });

  it("equals computeNodeRadius cubed", () => {
    expect(computeNodeVal(12, 1.5)).toBeCloseTo(
      computeNodeRadius(12, 1.5) ** 3,
      10,
    );
  });
});

describe("nodeRadiusForDegree (spec 130: sqrt by degree)", () => {
  it("grows with the square root of the degree, so hubs still differ", () => {
    const r0 = nodeRadiusForDegree(0);
    const r4 = nodeRadiusForDegree(4);
    const r16 = nodeRadiusForDegree(16);
    // sqrt: going 4 -> 16 adds as much as 0 -> 4.
    expect(r16 - r4).toBeCloseTo(r4 - r0, 5);
    expect(nodeRadiusForDegree(40)).toBeGreaterThan(nodeRadiusForDegree(30));
  });
});

describe("computeNodeRadius", () => {
  it("grows with neighbor count", () => {
    expect(computeNodeRadius(30, 1)).toBeGreaterThan(computeNodeRadius(0, 1));
  });

  it("scales with the multiplier", () => {
    expect(computeNodeRadius(10, 2)).toBeGreaterThan(computeNodeRadius(10, 1));
  });
});

describe("resolveSolidColor", () => {
  it("returns the color unchanged (as rgb()) when fully opaque", () => {
    const color = rgb(200, 100, 50, 1);
    expect(resolveSolidColor(color, "#000000")).toBe("rgb(200, 100, 50)");
  });

  it("blends toward the background when partially transparent", () => {
    const color = rgb(255, 255, 255, 0.5);
    expect(resolveSolidColor(color, "#000000")).toBe("rgb(128, 128, 128)");
  });

  it("returns the background color when fully transparent", () => {
    const color = rgb(255, 0, 0, 0);
    expect(resolveSolidColor(color, "#102030")).toBe("rgb(16, 32, 48)");
  });
});

describe("unitVectorFrom", () => {
  it("returns a unit vector pointing from `from` toward `to`", () => {
    const v = unitVectorFrom({ x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    expect(v).toEqual({ x: 1, y: 0, z: 0 });
  });

  it("normalizes a diagonal vector", () => {
    const v = unitVectorFrom({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 });
    expect(v.x).toBeCloseTo(0.6, 5);
    expect(v.y).toBeCloseTo(0.8, 5);
    expect(v.z).toBeCloseTo(0, 5);
  });

  it("returns a default direction when from and to coincide", () => {
    const v = unitVectorFrom({ x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: 1 });
    expect(v).toEqual({ x: 0, y: 0, z: 1 });
  });
});

describe("pointAlongDirection", () => {
  it("moves a point distance units along a unit vector", () => {
    const p = pointAlongDirection(
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 0, z: 0 },
      10,
    );
    expect(p).toEqual({ x: 10, y: 0, z: 0 });
  });

  it("offsets from a non-origin origin", () => {
    const p = pointAlongDirection(
      { x: 5, y: 5, z: 5 },
      { x: 0, y: 1, z: 0 },
      3,
    );
    expect(p).toEqual({ x: 5, y: 8, z: 5 });
  });
});

describe("computeOrbitPosition", () => {
  it("places the point along the reference direction at the given distance from target", () => {
    const pos = computeOrbitPosition(
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      50,
    );
    expect(pos).toEqual({ x: 50, y: 0, z: 0 });
  });

  it("offsets a non-origin target correctly", () => {
    const pos = computeOrbitPosition(
      { x: 5, y: 5, z: 0 },
      { x: 5, y: 15, z: 0 },
      20,
    );
    expect(pos.x).toBeCloseTo(5, 5);
    expect(pos.y).toBeCloseTo(25, 5);
    expect(pos.z).toBeCloseTo(0, 5);
  });
});

describe("distanceBetween", () => {
  it("returns 0 for coincident points", () => {
    expect(distanceBetween({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })).toBe(0);
  });

  it("returns the Euclidean distance between two points", () => {
    expect(distanceBetween({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 })).toBe(5);
  });
});

describe("subtractVec3", () => {
  it("subtracts componentwise", () => {
    expect(subtractVec3({ x: 5, y: 3, z: 1 }, { x: 2, y: 1, z: 1 })).toEqual({
      x: 3,
      y: 2,
      z: 0,
    });
  });
});

describe("addVec3", () => {
  it("adds componentwise", () => {
    expect(addVec3({ x: 5, y: 3, z: 1 }, { x: 2, y: 1, z: 1 })).toEqual({
      x: 7,
      y: 4,
      z: 2,
    });
  });

  it("is the inverse of subtractVec3", () => {
    const a = { x: 1, y: -2, z: 3 };
    const b = { x: 4, y: 5, z: -6 };
    expect(addVec3(subtractVec3(a, b), b)).toEqual(a);
  });
});

describe("computeBoundsCenter", () => {
  it("returns the single point for a single-point set", () => {
    expect(computeBoundsCenter([{ x: 1, y: 2, z: 3 }])).toEqual({
      x: 1,
      y: 2,
      z: 3,
    });
  });

  it("returns the midpoint of the bounding box for multiple points", () => {
    const center = computeBoundsCenter([
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 20, z: 30 },
      { x: 5, y: 5, z: 5 },
    ]);
    expect(center).toEqual({ x: 5, y: 10, z: 15 });
  });
});

describe("computeBoundsRadius", () => {
  it("returns 0 when all points coincide with the center", () => {
    const points = [{ x: 5, y: 5, z: 5 }];
    expect(computeBoundsRadius(points, { x: 5, y: 5, z: 5 })).toBe(0);
  });

  it("returns the farthest point's distance from the center", () => {
    const points = [
      { x: 1, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
      { x: 3, y: 0, z: 0 },
    ];
    expect(computeBoundsRadius(points, { x: 0, y: 0, z: 0 })).toBe(10);
  });
});

describe("computeBoundsRadiusWithSizes", () => {
  it("adds each point's own radius to its distance from center", () => {
    const points = [{ x: 5, y: 0, z: 0, radius: 3 }];
    expect(computeBoundsRadiusWithSizes(points, { x: 0, y: 0, z: 0 })).toBe(8);
  });

  it("a large nearby node can dominate over a small far node", () => {
    const points = [
      { x: 2, y: 0, z: 0, radius: 20 }, // close, but huge sphere: reach 22
      { x: 10, y: 0, z: 0, radius: 0 }, // far, but no size: reach 10
    ];
    expect(computeBoundsRadiusWithSizes(points, { x: 0, y: 0, z: 0 })).toBe(22);
  });

  it("matches computeBoundsRadius when all radii are 0", () => {
    const rawPoints = [
      { x: 1, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ];
    const sizedPoints = rawPoints.map((p) => ({ ...p, radius: 0 }));
    expect(
      computeBoundsRadiusWithSizes(sizedPoints, { x: 0, y: 0, z: 0 }),
    ).toBe(computeBoundsRadius(rawPoints, { x: 0, y: 0, z: 0 }));
  });
});

describe("computeFitDistance", () => {
  it("returns a larger distance for a larger radius", () => {
    expect(computeFitDistance(100, 50)).toBeGreaterThan(
      computeFitDistance(10, 50),
    );
  });

  it("returns a smaller distance for a wider field of view", () => {
    expect(computeFitDistance(50, 90)).toBeLessThan(computeFitDistance(50, 30));
  });

  it("applies the padding factor multiplicatively", () => {
    const base = computeFitDistance(50, 50, 1);
    const padded = computeFitDistance(50, 50, 1.2);
    expect(padded).toBeCloseTo(base * 1.2, 5);
  });
});

describe("ndcToScreen", () => {
  it("maps the NDC center (0, 0) to the screen center", () => {
    expect(ndcToScreen(0, 0, 800, 600)).toEqual({ x: 400, y: 300 });
  });

  it("maps NDC top-left (-1, 1) to screen top-left (0, 0)", () => {
    expect(ndcToScreen(-1, 1, 800, 600)).toEqual({ x: 0, y: 0 });
  });

  it("maps NDC bottom-right (1, -1) to screen bottom-right", () => {
    expect(ndcToScreen(1, -1, 800, 600)).toEqual({ x: 800, y: 600 });
  });
});

describe("crossProduct", () => {
  it("returns the standard basis relationship: x cross y = z", () => {
    const result = crossProduct({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(result).toEqual({ x: 0, y: 0, z: 1 });
  });

  it("returns the zero vector for parallel inputs", () => {
    const result = crossProduct({ x: 2, y: 0, z: 0 }, { x: 5, y: 0, z: 0 });
    expect(result).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe("computeViewNormal", () => {
  const fallback = { x: 0, y: 0, z: 1 };

  it("returns the fallback for fewer than 2 points", () => {
    expect(computeViewNormal([], fallback)).toEqual(fallback);
    expect(computeViewNormal([{ x: 1, y: 1, z: 1 }], fallback)).toEqual(
      fallback,
    );
  });

  it("returns the fallback when all points coincide (degenerate)", () => {
    const points = [
      { x: 3, y: 3, z: 3 },
      { x: 3, y: 3, z: 3 },
      { x: 3, y: 3, z: 3 },
    ];
    expect(computeViewNormal(points, fallback)).toEqual(fallback);
  });

  it("finds the Z axis as the normal for points scattered in the XY plane", () => {
    const points = [
      { x: 0, y: 0, z: 5 },
      { x: 10, y: 0, z: 5 },
      { x: 0, y: 10, z: 5 },
      { x: -5, y: 3, z: 5 },
      { x: 4, y: -7, z: 5 },
    ];
    const normal = computeViewNormal(points, fallback);
    // The plane z=5 has normal (0, 0, ±1); direction (sign) isn't
    // guaranteed by this function alone (orientTowardReference handles
    // that), so check magnitude only.
    expect(Math.abs(normal.z)).toBeCloseTo(1, 5);
    expect(Math.abs(normal.x)).toBeCloseTo(0, 5);
    expect(Math.abs(normal.y)).toBeCloseTo(0, 5);
  });

  it("finds the X axis as the normal for points scattered in the YZ plane", () => {
    const points = [
      { x: 2, y: 0, z: 0 },
      { x: 2, y: 5, z: 0 },
      { x: 2, y: 0, z: 5 },
      { x: 2, y: -3, z: 4 },
    ];
    const normal = computeViewNormal(points, fallback);
    expect(Math.abs(normal.x)).toBeCloseTo(1, 5);
    expect(Math.abs(normal.y)).toBeCloseTo(0, 5);
    expect(Math.abs(normal.z)).toBeCloseTo(0, 5);
  });

  it("falls back gracefully for collinear points (ambiguous plane)", () => {
    const points = [
      { x: 0, y: 0, z: 0 },
      { x: 1, y: 1, z: 1 },
      { x: 2, y: 2, z: 2 },
    ];
    const normal = computeViewNormal(points, fallback);
    // Any vector orthogonal to (1,1,1) is a valid answer; just confirm it's
    // actually orthogonal (dot product ~0) and unit length, i.e. not the
    // raw fallback sneaking through as a wrong-but-passing answer.
    const dot = normal.x * 1 + normal.y * 1 + normal.z * 1;
    expect(Math.abs(dot)).toBeLessThan(1e-4);
    const length = Math.sqrt(
      normal.x * normal.x + normal.y * normal.y + normal.z * normal.z,
    );
    expect(length).toBeCloseTo(1, 5);
  });
});

describe("orientTowardReference", () => {
  it("leaves the normal unchanged when it already points toward the reference", () => {
    const normal = { x: 0, y: 0, z: 1 };
    const result = orientTowardReference(
      normal,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: 10 },
    );
    expect(result).toEqual(normal);
  });

  it("flips the normal when it points away from the reference", () => {
    const normal = { x: 0, y: 0, z: 1 };
    const result = orientTowardReference(
      normal,
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 0, z: -10 },
    );
    expect(result.x).toBeCloseTo(0, 10);
    expect(result.y).toBeCloseTo(0, 10);
    expect(result.z).toBeCloseTo(-1, 10);
  });
});

describe("dashed ring (spec 130, 3D missing note)", () => {
  it("divides the circumference into whole 3:2 dash periods", () => {
    const { radius, dash } = dashedRingGeometry(128);
    const period = dash[0] + dash[1];
    const dashes = (2 * Math.PI * radius) / period;
    expect(dashes).toBeCloseTo(Math.round(dashes), 6);
    expect(dash[0] / dash[1]).toBeCloseTo(1.5, 6);
  });

  it("keeps the ring inside the texture with its stroke", () => {
    const { radius, lineWidth } = dashedRingGeometry(128);
    expect(radius + lineWidth / 2).toBeLessThanOrEqual(64);
  });

  it("sizes the sprite so the ring sits on the sphere's outline", () => {
    const { radius } = dashedRingGeometry(128);
    const diameter = ringSpriteDiameter(5);
    // ring radius in world units = sprite half-width * (radius / half texture)
    expect((diameter / 2) * (radius / 64)).toBeCloseTo(5, 6);
  });
});
