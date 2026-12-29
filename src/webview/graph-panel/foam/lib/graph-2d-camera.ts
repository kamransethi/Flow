/**
 * Orthographic pan/zoom camera for the GPU 2D graph renderer (spec 184).
 * Graph-space coordinates use y-down like d3-force, so screen projection is a
 * plain centre/zoom transform. Flights ease cubic and respect reduced motion.
 */

export interface CameraPoint {
  x: number;
  y: number;
}

export interface Graph2DCameraState extends CameraPoint {
  zoom: number;
}

export interface CameraBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface CameraViewport {
  width: number;
  height: number;
}

export interface CameraPadding {
  x: number;
  y: number;
}

export const MIN_CAMERA_ZOOM = 0.06;
export const MAX_CAMERA_ZOOM = 8;

interface CameraAnimation {
  start: number;
  duration: number;
  from: Graph2DCameraState;
  to: Graph2DCameraState;
}

export interface CameraFramePadding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function clampCameraZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_CAMERA_ZOOM, Math.max(MIN_CAMERA_ZOOM, zoom));
}

export function prefersReducedMotion2D(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function motionDuration2D(ms: number): number {
  return prefersReducedMotion2D() ? 0 : ms;
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/** Fit bounds inside the viewport with CSS-pixel padding on each side. */
export function computeFitCamera(
  bounds: CameraBounds,
  viewport: CameraViewport,
  padding: CameraPadding,
  maxZoom: number | null = null,
): Graph2DCameraState {
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const availW = Math.max(1, viewport.width - padding.x * 2);
  const availH = Math.max(1, viewport.height - padding.y * 2);
  let zoom = clampCameraZoom(Math.min(availW / width, availH / height));
  if (maxZoom != null && Number.isFinite(maxZoom)) {
    zoom = clampCameraZoom(Math.min(zoom, maxZoom));
  }
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    zoom,
  };
}

/**
 * Fit bounds into a viewport with asymmetric CSS-pixel padding (focus framing
 * leaves stage margins around the neighbourhood).
 */
export function computeFrameCamera(
  bounds: CameraBounds,
  viewport: CameraViewport,
  padding: CameraFramePadding,
  maxZoom: number | null = null,
  minZoom: number | null = null,
): Graph2DCameraState {
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const availW = Math.max(1, viewport.width - padding.left - padding.right);
  const availH = Math.max(1, viewport.height - padding.top - padding.bottom);
  let zoom = Math.min(availW / width, availH / height);
  if (maxZoom != null && Number.isFinite(maxZoom)) {
    zoom = Math.min(zoom, maxZoom);
  }
  if (minZoom != null && Number.isFinite(minZoom)) {
    zoom = Math.max(zoom, minZoom);
  }
  zoom = clampCameraZoom(zoom);
  const wcX = (bounds.minX + bounds.maxX) / 2;
  const wcY = (bounds.minY + bounds.maxY) / 2;
  return {
    x: wcX - (padding.left + availW / 2 - viewport.width / 2) / zoom,
    y: wcY - (padding.top + availH / 2 - viewport.height / 2) / zoom,
    zoom,
  };
}

export function graphToScreen(
  camera: Graph2DCameraState,
  point: CameraPoint,
  viewport: CameraViewport,
): CameraPoint {
  return {
    x: (point.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (point.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

export function screenToGraph(
  camera: Graph2DCameraState,
  point: CameraPoint,
  viewport: CameraViewport,
): CameraPoint {
  return {
    x: camera.x + (point.x - viewport.width / 2) / camera.zoom,
    y: camera.y + (point.y - viewport.height / 2) / camera.zoom,
  };
}

/** Zoom around a screen-space anchor, keeping its graph point fixed. */
export function zoomAroundScreen(
  camera: Graph2DCameraState,
  anchor: CameraPoint,
  viewport: CameraViewport,
  factor: number,
): Graph2DCameraState {
  const nextZoom = clampCameraZoom(camera.zoom * factor);
  const before = screenToGraph(camera, anchor, viewport);
  return {
    x: before.x - (anchor.x - viewport.width / 2) / nextZoom,
    y: before.y - (anchor.y - viewport.height / 2) / nextZoom,
    zoom: nextZoom,
  };
}

export class Graph2DCamera {
  private view: Graph2DCameraState = { x: 0, y: 0, zoom: 1 };
  private animation: CameraAnimation | null = null;

  constructor(
    private readonly onChange: (state: Graph2DCameraState) => void,
    private readonly reducedMotion: () => boolean = prefersReducedMotion2D,
  ) {}

  get state(): Graph2DCameraState {
    return this.view;
  }

  isAnimating(): boolean {
    return this.animation !== null;
  }

  setState(next: Graph2DCameraState): void {
    this.animation = null;
    this.view = { x: next.x, y: next.y, zoom: clampCameraZoom(next.zoom) };
    this.onChange(this.view);
  }

  snapTo(target: Graph2DCameraState): void {
    this.setState(target);
  }

  flyTo(
    target: Graph2DCameraState,
    duration = 420,
    now = performance.now(),
    delay = 0,
  ): void {
    const ms = this.reducedMotion() ? 0 : duration;
    if (ms <= 0) {
      this.setState(target);
      return;
    }
    this.animation = {
      start: now + Math.max(0, delay),
      duration: ms,
      from: { ...this.view },
      to: { x: target.x, y: target.y, zoom: clampCameraZoom(target.zoom) },
    };
  }

  /** Snaps an in-flight tween to its target (reduced motion, cancel). */
  finish(): boolean {
    const animation = this.animation;
    if (!animation) return false;
    this.animation = null;
    this.view = { ...animation.to };
    this.onChange(this.view);
    return true;
  }

  zoomBy(factor: number, duration = 200, now = performance.now()): void {
    this.flyTo(
      {
        x: this.view.x,
        y: this.view.y,
        zoom: clampCameraZoom(this.view.zoom * factor),
      },
      duration,
      now,
    );
  }

  zoomAtScreen(
    anchor: CameraPoint,
    viewport: CameraViewport,
    factor: number,
  ): void {
    const next = zoomAroundScreen(this.view, anchor, viewport, factor);
    this.setState(next);
  }

  panBy(dx: number, dy: number): void {
    this.setState({
      x: this.view.x + dx,
      y: this.view.y + dy,
      zoom: this.view.zoom,
    });
  }

  cancel(): void {
    this.animation = null;
  }

  /** Advances any flight; returns true while more frames are needed. */
  step(now = performance.now()): boolean {
    const animation = this.animation;
    if (!animation) return false;
    if (this.reducedMotion()) {
      this.animation = null;
      this.view = { ...animation.to };
      this.onChange(this.view);
      return false;
    }
    const t = Math.min(
      1,
      Math.max(0, (now - animation.start) / animation.duration),
    );
    const eased = easeInOutCubic(t);
    this.view = {
      x: animation.from.x + (animation.to.x - animation.from.x) * eased,
      y: animation.from.y + (animation.to.y - animation.from.y) * eased,
      zoom: clampCameraZoom(
        animation.from.zoom + (animation.to.zoom - animation.from.zoom) * eased,
      ),
    };
    if (t >= 1) this.animation = null;
    this.onChange(this.view);
    return this.animation !== null;
  }
}
