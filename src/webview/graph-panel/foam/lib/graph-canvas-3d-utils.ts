import { scaleSqrt } from "d3-scale";
import { rgb } from "d3-color";
import type { RGBColor } from "d3-color";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Degree at which nodes stop growing. */
export const NODE_DEGREE_CEILING = 64;

/**
 * Node radius by degree, shared by the 2D and 3D canvases. Square root
 * (spec 130) so hubs keep growing past a handful of links without one
 * giant node; clamped at NODE_DEGREE_CEILING.
 */
const nodeRadiusScale = scaleSqrt()
  .domain([0, NODE_DEGREE_CEILING])
  .range([0.6, 3])
  .clamp(true);

/** Unscaled node radius for `degree` distinct neighbours. */
export function nodeRadiusForDegree(degree: number): number {
  return nodeRadiusScale(degree);
}

/**
 * 3D spheres read much larger on screen than the equivalent 2D circle at
 * the same nominal radius (a filled 3D volume vs. a flat 2D disc, plus
 * perspective/lighting cues add visual weight) — this scales the rendered
 * sphere radius down to 35% (a 65% reduction) to compensate.
 */
const NODE_SIZE_SCALE = 0.35;

/**
 * The actual rendered sphere radius (before nodeRelSize scaling) for a
 * node with `neighborCount` neighbors. Exposed separately from
 * computeNodeVal so camera-fit math can account for how large a node's
 * sphere actually is on screen, not just where its center sits.
 */
export function computeNodeRadius(
  neighborCount: number,
  multiplier: number,
): number {
  return nodeRadiusScale(neighborCount) * multiplier * NODE_SIZE_SCALE;
}

/**
 * 3d-force-graph derives sphere radius as roughly cbrt(nodeVal) — cubing
 * computeNodeRadius here keeps node sizes visually comparable between the
 * 2D and 3D views (2D uses computeNodeRadius's value directly as a pixel
 * radius; 3D's nodeVal accessor must supply the pre-cbrt volume).
 */
export function computeNodeVal(
  neighborCount: number,
  multiplier: number,
): number {
  return computeNodeRadius(neighborCount, multiplier) ** 3;
}

/**
 * three.Color does not parse alpha out of rgba()/hsla() strings, so any
 * color carrying opacity (e.g. "lessened" node/link states) must be
 * pre-blended to a solid rgb() string before reaching the 3D renderer.
 */
export function resolveSolidColor(color: RGBColor, background: string): string {
  const bg = rgb(background);
  const alpha = color.opacity ?? 1;
  const r = Math.round(color.r * alpha + bg.r * (1 - alpha));
  const g = Math.round(color.g * alpha + bg.g * (1 - alpha));
  const b = Math.round(color.b * alpha + bg.b * (1 - alpha));
  return `rgb(${r}, ${g}, ${b})`;
}

export function distanceBetween(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function subtractVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function unitVectorFrom(from: Vec3, to: Vec3): Vec3 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length === 0) {
    return { x: 0, y: 0, z: 1 };
  }
  return { x: dx / length, y: dy / length, z: dz / length };
}

/** A point `distance` units from `origin`, along unit vector `direction`. */
export function pointAlongDirection(
  origin: Vec3,
  direction: Vec3,
  distance: number,
): Vec3 {
  return {
    x: origin.x + direction.x * distance,
    y: origin.y + direction.y * distance,
    z: origin.z + direction.z * distance,
  };
}

/**
 * A point `distance` units from `target`, along the direction from
 * `target` toward `referencePoint`. Used to move the 3D camera toward or
 * away from a look-at target while preserving the current viewing angle.
 */
export function computeOrbitPosition(
  target: Vec3,
  referencePoint: Vec3,
  distance: number,
): Vec3 {
  return pointAlongDirection(
    target,
    unitVectorFrom(target, referencePoint),
    distance,
  );
}

/** The center of the axis-aligned bounding box enclosing all points. */
export function computeBoundsCenter(points: Vec3[]): Vec3 {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    z: (minZ + maxZ) / 2,
  };
}

/** The farthest distance from `center` to any of `points`. */
export function computeBoundsRadius(points: Vec3[], center: Vec3): number {
  let radius = 0;
  for (const p of points) {
    const d = distanceBetween(p, center);
    if (d > radius) radius = d;
  }
  return radius;
}

/**
 * Like computeBoundsRadius, but accounts for each point's own rendered
 * size (e.g. a node's sphere radius), not just where its center sits.
 * Without this, a camera fit computed purely from node positions can end
 * up too close whenever large-radius nodes (e.g. high-degree hubs) sit
 * near the center — their spheres then dominate the frame even though
 * their *centers* were correctly "in bounds".
 */
export function computeBoundsRadiusWithSizes(
  points: Array<Vec3 & { radius: number }>,
  center: Vec3,
): number {
  let radius = 0;
  for (const p of points) {
    const d = distanceBetween(p, center) + p.radius;
    if (d > radius) radius = d;
  }
  return radius;
}

/**
 * Camera distance needed so a sphere of `radius` world units is fully
 * visible within `fovDegrees` (vertical field of view), with a padding
 * multiplier applied afterward for visual breathing room. This is the
 * correct perspective-camera fit formula — `radius / tan(halfFov)` — used
 * in place of 3d-force-graph's own zoomToFit, which computes this distance
 * incorrectly (uses atan where the geometry calls for tan) and aims the
 * camera at the world origin instead of the fitted subset's actual center.
 */
export function computeFitDistance(
  radius: number,
  fovDegrees: number,
  paddingFactor = 1.15,
): number {
  const halfFovRadians = (fovDegrees / 2) * (Math.PI / 180);
  return (radius / Math.tan(halfFovRadians)) * paddingFactor;
}

/** Converts normalized device coordinates ([-1, 1]) to CSS pixel coordinates. */
export function ndcToScreen(
  ndcX: number,
  ndcY: number,
  width: number,
  height: number,
): { x: number; y: number } {
  return {
    x: ((ndcX + 1) / 2) * width,
    // NDC's Y axis points up; canvas/screen Y points down.
    y: ((1 - ndcY) / 2) * height,
  };
}

export function crossProduct(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function normalize(v: Vec3): Vec3 | null {
  const length = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
  if (length < 1e-9) return null;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

const POWER_ITERATION_STEPS = 25;

/**
 * The unit normal of the plane that best fits `points` (i.e. the axis
 * along which the points vary *least*) — the direction a camera should
 * look along so the points appear as flat/2D as possible from its
 * viewpoint. Uses power iteration on the points' covariance matrix rather
 * than a general eigensolver, since only the two dominant axes are needed
 * (the third — the normal — falls out as their cross product).
 *
 * Returns `fallback` for fewer than 2 points, or for any degenerate input
 * (all points coincide, or variance can't be resolved into two distinct
 * axes) rather than guessing.
 */
export function computeViewNormal(points: Vec3[], fallback: Vec3): Vec3 {
  if (points.length < 2) return fallback;

  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const p of points) {
    mx += p.x;
    my += p.y;
    mz += p.z;
  }
  mx /= points.length;
  my /= points.length;
  mz /= points.length;

  let cxx = 0;
  let cyy = 0;
  let czz = 0;
  let cxy = 0;
  let cxz = 0;
  let cyz = 0;
  for (const p of points) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const dz = p.z - mz;
    cxx += dx * dx;
    cyy += dy * dy;
    czz += dz * dz;
    cxy += dx * dy;
    cxz += dx * dz;
    cyz += dy * dz;
  }

  const applyCovariance = (v: Vec3): Vec3 => ({
    x: cxx * v.x + cxy * v.y + cxz * v.z,
    y: cxy * v.x + cyy * v.y + cyz * v.z,
    z: cxz * v.x + cyz * v.y + czz * v.z,
  });

  const powerIterate = (seed: Vec3, apply: (v: Vec3) => Vec3): Vec3 | null => {
    let v = seed;
    for (let i = 0; i < POWER_ITERATION_STEPS; i++) {
      const next = normalize(apply(v));
      if (!next) return null;
      v = next;
    }
    return v;
  };

  const v1 =
    powerIterate({ x: 1, y: 0, z: 0 }, applyCovariance) ??
    powerIterate({ x: 0, y: 1, z: 0 }, applyCovariance);
  if (!v1) return fallback; // degenerate: all points coincide

  // Deflate the covariance matrix (remove the v1 component) so the next
  // power iteration converges to the second-largest-variance direction
  // instead of re-finding v1.
  const cv1 = applyCovariance(v1);
  const lambda1 = v1.x * cv1.x + v1.y * cv1.y + v1.z * cv1.z;
  const applyDeflated = (v: Vec3): Vec3 => {
    const cv = applyCovariance(v);
    const dot = v1.x * v.x + v1.y * v.y + v1.z * v.z;
    return {
      x: cv.x - lambda1 * dot * v1.x,
      y: cv.y - lambda1 * dot * v1.y,
      z: cv.z - lambda1 * dot * v1.z,
    };
  };

  const seed2 =
    Math.abs(v1.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
  let v2 = powerIterate(seed2, applyDeflated);

  if (!v2) {
    // Degenerate: points are collinear (variance along one axis only) —
    // the plane through them is ambiguous, so pick any axis orthogonal to
    // v1 as the second basis vector.
    v2 = normalize(crossProduct(v1, seed2));
    if (!v2) return fallback;
  } else {
    // Re-orthogonalize against v1 (Gram-Schmidt) to correct floating-point
    // drift accumulated over the power iterations.
    const dot = v1.x * v2.x + v1.y * v2.y + v1.z * v2.z;
    const orthogonalized = normalize({
      x: v2.x - dot * v1.x,
      y: v2.y - dot * v1.y,
      z: v2.z - dot * v1.z,
    });
    if (!orthogonalized) return fallback;
    v2 = orthogonalized;
  }

  return normalize(crossProduct(v1, v2)) ?? fallback;
}

/**
 * Flips `normal` (a direction from `center`) if needed so it points
 * roughly toward `reference` rather than away from it — used to keep a
 * camera reorientation on the same side of a plane it was already
 * viewing from, instead of jumping to the opposite side.
 */
export function orientTowardReference(
  normal: Vec3,
  center: Vec3,
  reference: Vec3,
): Vec3 {
  const towardReference = unitVectorFrom(center, reference);
  const dot =
    normal.x * towardReference.x +
    normal.y * towardReference.y +
    normal.z * towardReference.z;
  return dot < 0 ? { x: -normal.x, y: -normal.y, z: -normal.z } : normal;
}

/** Side (px) of the square texture the 3D missing-note ring is drawn on. */
export const RING_TEXTURE_SIZE = 128;
/** The ring's radius as a fraction of half the texture (room for the stroke). */
const RING_RADIUS_FRACTION = 0.84;
/** Dashes around the ring; dash:gap is 3:2 like the 2D ring (mockup). */
const RING_DASH_COUNT = 9;

/**
 * Geometry of the dashed ring texture for a missing note in 3D (spec 130):
 * radius, stroke width and a 3:2 dash pattern that divides the circumference
 * evenly, so the ring has no short dash where it closes.
 */
export function dashedRingGeometry(size = RING_TEXTURE_SIZE): {
  radius: number;
  lineWidth: number;
  dash: [number, number];
} {
  const radius = (size / 2) * RING_RADIUS_FRACTION;
  const period = (2 * Math.PI * radius) / RING_DASH_COUNT;
  return {
    radius,
    lineWidth: size * 0.07,
    dash: [period * 0.6, period * 0.4],
  };
}

/** Sprite width (world units) so the drawn ring matches a sphere of `radius`. */
export function ringSpriteDiameter(sphereRadius: number): number {
  return (2 * sphereRadius) / RING_RADIUS_FRACTION;
}
