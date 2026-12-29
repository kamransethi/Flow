/**
 * Camera fitting helpers for the 2D canvas engine (spec 221): whole-graph fit
 * and selection neighbourhood framing (reserving room for the detail card).
 */
import type { Graph2DNode } from "./graph-2d-data";
import {
  computeFitCamera,
  computeFrameCamera,
  type CameraBounds,
  type CameraViewport,
  type Graph2DCameraState,
} from "./graph-2d-camera";

export const FOCUS_MAX_ZOOM = 2.5;
export const FOCUS_MIN_ZOOM = 0.2;

export function fitCameraForNodes(
  nodes: readonly Graph2DNode[],
  viewport: CameraViewport,
  maxFitZoom: number | null,
): Graph2DCameraState | null {
  if (nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    minX = Math.min(minX, x - node.radius);
    minY = Math.min(minY, y - node.radius);
    maxX = Math.max(maxX, x + node.radius);
    maxY = Math.max(maxY, y + node.radius);
  }
  if (!Number.isFinite(minX)) return null;
  const bounds: CameraBounds = { minX, minY, maxX, maxY };
  const padding = {
    x: Math.min(96, viewport.width * 0.1),
    y: Math.min(92, viewport.height * 0.14),
  };
  return computeFitCamera(bounds, viewport, padding, maxFitZoom);
}

export function focusFrameCamera(
  nodes: readonly Graph2DNode[],
  nodeId: string,
  neighborIds: readonly string[],
  viewport: CameraViewport,
  maxZoom?: number,
): Graph2DCameraState | null {
  const ids = new Set([nodeId, ...neighborIds]);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const node of nodes) {
    if (!ids.has(node.id)) continue;
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    count++;
  }
  if (count === 0) return null;
  const margin = 14;
  const compact = viewport.width < 900;
  return computeFrameCamera(
    {
      minX: minX - margin,
      minY: minY - margin,
      maxX: maxX + margin,
      maxY: maxY + margin,
    },
    viewport,
    {
      left: compact ? 36 : 66,
      right: compact ? 54 : 336,
      top: 66,
      bottom: 94,
    },
    Math.min(maxZoom ?? FOCUS_MAX_ZOOM, FOCUS_MAX_ZOOM),
    FOCUS_MIN_ZOOM,
  );
}
