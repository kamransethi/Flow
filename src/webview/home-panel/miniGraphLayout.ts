/**
 * Pure layout for the Flow Home mini graph: the open note in the middle and
 * its neighbours on a circle, in input order, starting straight above.
 */

export const MINI_GRAPH_LABEL_MIN_WIDTH = 240;
/** Most neighbours the mini graph draws; the lists carry the rest. */
export const MINI_GRAPH_MAX_NODES = 12;

export interface MiniGraphInput {
  count: number;
  width: number;
  height: number;
}

export interface MiniGraphPoint {
  index: number;
  x: number;
  y: number;
  /** Degrees; -90 is straight up. */
  angle: number;
}

export interface MiniGraphLayout {
  centre: { x: number; y: number };
  radius: number;
  points: MiniGraphPoint[];
  showLabels: boolean;
}

export function layoutMiniGraph({
  count,
  width,
  height,
}: MiniGraphInput): MiniGraphLayout {
  const centre = { x: width / 2, y: height / 2 };
  const radius = Math.min(width, height) * 0.36;
  const total = Math.max(0, Math.min(count, MINI_GRAPH_MAX_NODES));
  const points: MiniGraphPoint[] = [];
  for (let index = 0; index < total; index++) {
    const angle = -90 + (360 / total) * index;
    const rad = (angle * Math.PI) / 180;
    points.push({
      index,
      angle,
      x: centre.x + radius * Math.cos(rad),
      y: centre.y + radius * Math.sin(rad),
    });
  }
  return {
    centre,
    radius,
    points,
    showLabels: width >= MINI_GRAPH_LABEL_MIN_WIDTH,
  };
}
