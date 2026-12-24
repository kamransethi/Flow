/**
 * Camera, orbit controls, flight easing and auto-orbit for the 3D graph
 * (spec 183). Owns the OrbitControls instance and every camera transition.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  canonicalDirection3D,
  computeFocusView3D,
  HALF_FOV_RAD,
  overviewDistance3D,
  type Graph3DLayout,
  type Vec3,
} from "./graph-3d-layout";

export const GRAPH_3D_FOV_DEG = (HALF_FOV_RAD * 360) / Math.PI;

export interface Graph3DCameraOptions {
  domElement: HTMLElement;
  getLayout: () => Graph3DLayout | null;
  getAspect: () => number;
  isFocused: () => boolean;
  onFocus: (nodeId: string) => void;
  onRelease: () => void;
}

interface Flight {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  start: number;
  duration: number;
  arcOffset: THREE.Vector3 | null;
  intro: boolean;
  cancelable: boolean;
  onDone: (() => void) | null;
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function motionDuration3D(ms: number): number {
  return reducedMotion() ? 0 : ms;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Graph3DCamera {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private flight: Flight | null = null;
  private autoOrbit = true;
  private idleTimer: number | null = null;

  constructor(private readonly opts: Graph3DCameraOptions) {
    this.camera = new THREE.PerspectiveCamera(GRAPH_3D_FOV_DEG, 1, 0.4, 5000);
    this.camera.position.set(0, 120, 440);
    this.controls = new OrbitControls(this.camera, opts.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.85;
    this.controls.panSpeed = 0.6;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 2.5;
    this.controls.maxDistance = 2200;
    this.controls.autoRotateSpeed = 0.42;
    this.controls.autoRotate = false;
    this.controls.addEventListener("start", this.onControlsStart);
    this.controls.addEventListener("end", this.onControlsEnd);
  }

  setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    if (!enabled) this.controls.autoRotate = false;
    else this.resumeAutoRotate();
  }

  cancelFlightForPointer(): boolean {
    if (!this.flight) return true;
    if (this.flight.cancelable) {
      this.finishFlight(true);
      return true;
    }
    return false;
  }

  isFlying(): boolean {
    return this.flight !== null;
  }

  currentDirection(): Vec3 {
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-8) return canonicalDirection3D();
    dir.normalize();
    return { x: dir.x, y: dir.y, z: dir.z };
  }

  private directionVector(dir: Vec3): THREE.Vector3 {
    return new THREE.Vector3(dir.x, dir.y, dir.z).normalize();
  }

  private overviewDistance(): number {
    const layout = this.opts.getLayout();
    if (!layout) return 450;
    return overviewDistance3D(layout, Math.max(0.2, this.opts.getAspect()));
  }

  startIntro(): void {
    const layout = this.opts.getLayout();
    if (!layout) return;
    const target = new THREE.Vector3(
      layout.boundsCenter.x,
      layout.boundsCenter.y,
      layout.boundsCenter.z,
    );
    const dir = this.directionVector(canonicalDirection3D());
    const dist = this.overviewDistance();
    const fromDir = new THREE.Vector3(
      dir.x + 0.16,
      dir.y + 0.24,
      dir.z,
    ).normalize();
    this.camera.position.copy(target).addScaledVector(fromDir, dist * 1.22);
    this.controls.target.copy(target);
    this.camera.lookAt(target);
    this.startFlight(
      target.clone().addScaledVector(dir, dist),
      target,
      motionDuration3D(1800),
      {
        intro: true,
        cancelable: true,
        onDone: () => this.resumeAutoRotate(),
      },
    );
  }

  centerOnNode(
    nodeId: string,
    _zoom?: number,
    duration = 300,
    _neighborIds?: string[],
  ): void {
    const layout = this.opts.getLayout();
    if (!layout || !layout.byId.has(nodeId)) return;
    if (this.flight) this.finishFlight(true);
    this.opts.onFocus(nodeId);
    const view = computeFocusView3D(
      layout,
      nodeId,
      this.currentDirection(),
      Math.max(0.2, this.opts.getAspect()),
    );
    const target = new THREE.Vector3(
      view.target.x,
      view.target.y,
      view.target.z,
    );
    const dir = this.directionVector(view.direction);
    const toPos = target.clone().addScaledVector(dir, view.distance);
    this.controls.autoRotate = false;
    this.clearIdleTimer();
    this.startFlight(
      toPos,
      target,
      motionDuration3D(Math.max(700, duration || 0)),
      {
        arc: 0.035,
        cancelable: false,
        onDone: () => {
          if (this.opts.isFocused()) this.controls.autoRotate = false;
        },
      },
    );
  }

  zoomToFit(duration = 500): void {
    if (this.opts.isFocused()) {
      this.releaseFocus({ fit: true, canonical: false, duration });
      return;
    }
    this.fitOverview(this.currentDirection(), duration);
  }

  resetView(duration = 500): void {
    if (this.opts.isFocused()) {
      this.releaseFocus({ fit: true, canonical: true, duration });
      return;
    }
    this.fitOverview(canonicalDirection3D(), duration);
  }

  zoom(zoom: number, _duration = 300): void {
    if (!this.opts.getLayout()) return;
    if (this.flight) this.finishFlight(true);
    const target = this.controls.target.clone();
    const dist = clamp(
      this.overviewDistance() / clamp(zoom, 0.1, 50),
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    const toPos = target
      .clone()
      .addScaledVector(this.directionVector(this.currentDirection()), dist);
    this.controls.autoRotate = false;
    this.startFlight(toPos, target, motionDuration3D(220), {
      cancelable: false,
      onDone: () => this.resumeAutoRotate(),
    });
  }

  zoomBy(factor: number, _duration = 300): void {
    if (!this.opts.getLayout() || factor <= 0) return;
    if (this.flight) this.finishFlight(true);
    const target = this.controls.target.clone();
    const current = this.camera.position.distanceTo(target);
    const dist = clamp(
      current / factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    const toPos = target
      .clone()
      .addScaledVector(this.directionVector(this.currentDirection()), dist);
    this.controls.autoRotate = false;
    this.startFlight(toPos, target, motionDuration3D(220), {
      cancelable: false,
      onDone: () => this.resumeAutoRotate(),
    });
  }

  handleEscape(): void {
    if (this.flight) this.finishFlight(true);
    if (this.opts.isFocused()) {
      this.releaseFocus({ fit: true, canonical: false, duration: 500 });
    } else {
      this.fitOverview(this.currentDirection(), 500);
    }
  }

  releaseFocus(opts: {
    fit: boolean;
    canonical?: boolean;
    duration?: number;
  }): void {
    if (this.flight) this.finishFlight(true);
    this.opts.onRelease();
    if (opts.fit) {
      this.fitOverview(
        opts.canonical ? canonicalDirection3D() : this.currentDirection(),
        opts.duration ?? 900,
      );
    } else {
      this.resumeAutoRotate();
    }
  }

  private fitOverview(direction: Vec3, duration: number): void {
    const layout = this.opts.getLayout();
    if (!layout) return;
    const target = new THREE.Vector3(
      layout.boundsCenter.x,
      layout.boundsCenter.y,
      layout.boundsCenter.z,
    );
    const dir = this.directionVector(direction);
    const toPos = target.clone().addScaledVector(dir, this.overviewDistance());
    this.startFlight(toPos, target, motionDuration3D(duration), {
      cancelable: false,
      onDone: () => this.resumeAutoRotate(),
    });
  }

  private startFlight(
    toPos: THREE.Vector3,
    toTarget: THREE.Vector3,
    duration: number,
    opts: {
      arc?: number;
      intro?: boolean;
      cancelable?: boolean;
      onDone?: (() => void) | null;
    } = {},
  ): void {
    if (this.flight) this.finishFlight(true);
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    if (duration <= 0) {
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.camera.lookAt(toTarget);
      this.controls.enabled = true;
      this.controls.update();
      opts.onDone?.();
      return;
    }
    const dir = new THREE.Vector3().subVectors(toPos, fromPos);
    let arcOffset: THREE.Vector3 | null = null;
    if ((opts.arc ?? 0) > 0 && dir.lengthSq() > 1e-6) {
      const side = new THREE.Vector3().crossVectors(
        dir,
        new THREE.Vector3(0, 1, 0),
      );
      if (side.lengthSq() > 1e-6) {
        arcOffset = side
          .normalize()
          .multiplyScalar((opts.arc ?? 0) * dir.length());
      }
    }
    this.flight = {
      fromPos,
      toPos: toPos.clone(),
      fromTarget,
      toTarget: toTarget.clone(),
      start: performance.now(),
      duration,
      arcOffset,
      intro: opts.intro ?? false,
      cancelable: opts.cancelable ?? false,
      onDone: opts.onDone ?? null,
    };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
    this.clearIdleTimer();
  }

  finishFlight(immediate: boolean): void {
    if (!this.flight) return;
    const f = this.flight;
    this.flight = null;
    if (immediate) {
      this.camera.position.copy(f.toPos);
      this.controls.target.copy(f.toTarget);
    }
    this.camera.lookAt(f.toTarget);
    this.controls.enabled = true;
    this.controls.update();
    f.onDone?.();
  }

  update(now: number, dt: number): void {
    if (this.flight) {
      const f = this.flight;
      const t = clamp((now - f.start) / Math.max(1, f.duration), 0, 1);
      const e = f.intro
        ? 1 - Math.pow(1 - t, 3)
        : t < 0.5
          ? 4 * t * t * t
          : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(f.fromPos, f.toPos, e);
      if (f.arcOffset) {
        this.camera.position.addScaledVector(
          f.arcOffset,
          Math.sin(Math.PI * e),
        );
      }
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, e);
      this.camera.lookAt(this.controls.target);
      if (t >= 1) this.finishFlight(false);
    } else if (this.controls.enabled) {
      this.controls.update(dt);
    }
  }

  private resumeAutoRotate(): void {
    const enabled = this.autoOrbit && !reducedMotion();
    this.controls.autoRotate =
      enabled && !this.opts.isFocused() && this.flight === null;
    if (!this.controls.autoRotate) this.clearIdleTimer();
    else this.scheduleAutoRotate();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private scheduleAutoRotate(): void {
    this.clearIdleTimer();
    if (reducedMotion() || !this.autoOrbit) return;
    this.idleTimer = window.setTimeout(() => {
      if (
        !this.opts.isFocused() &&
        !this.flight &&
        !reducedMotion() &&
        this.autoOrbit
      ) {
        this.controls.autoRotate = true;
      }
    }, 6500);
  }

  private readonly onControlsStart = (): void => {
    this.clearIdleTimer();
    this.controls.autoRotate = false;
  };

  private readonly onControlsEnd = (): void => {
    this.scheduleAutoRotate();
  };

  dispose(): void {
    this.clearIdleTimer();
    this.controls.removeEventListener("start", this.onControlsStart);
    this.controls.removeEventListener("end", this.onControlsEnd);
    this.controls.dispose();
  }
}
