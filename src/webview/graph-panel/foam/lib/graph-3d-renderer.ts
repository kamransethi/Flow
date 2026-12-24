/**
 * Bespoke Three.js renderer for the cinematic 3D graph (spec 183).
 * Instanced shaded orbs, additive halos/links, constellation haze and focus
 * arcs live here; camera flights are in Graph3DCamera, pointers in
 * Graph3DInput, DOM labels in Graph3DLabelLayer.
 */
import * as THREE from "three";
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GroupRule } from "../protocol";
import type { VisibleGraph } from "./graph-view-model";
import type { GraphStates, LinkAnimation, ResolvedStyle } from "./types";
import {
  computeGraph3DLayout,
  HALF_FOV_RAD,
  overviewDistance3D,
  projectLayoutNodes,
  type Graph3DLayout,
} from "./graph-3d-layout";
import { makeRadialTexture, makeRingTexture } from "./graph-3d-shaders";
import { Graph3DLabelLayer } from "./graph-3d-labels";
import { paletteOf } from "./colors";
import { getCSSVar, getDefaultStyle } from "./defaults";
import {
  buildVaultObjects,
  createStarfieldObjects,
  disposeGroup,
  markAttr,
  typedAttr,
  type VaultObjects,
} from "./graph-3d-objects";
import { buildFocusObjects, type FocusObjects } from "./graph-3d-focus";
import { Graph3DCamera } from "./graph-3d-camera";
import { Graph3DInput } from "./graph-3d-input";

export interface Graph3DRendererOptions {
  container: HTMLElement;
  labelLayer: HTMLElement;
  tooltip: HTMLElement;
  onHover: (id: string | null) => void;
  onNodeClick: (detail: { nodeId: string; append: boolean }) => void;
  onBackgroundClick: (detail: { append: boolean }) => void;
  onLockChange: (detail: { locked: boolean; title?: string }) => void;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Graph3DRenderer {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam: Graph3DCamera;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly input: Graph3DInput;
  private readonly vaultGroup = new THREE.Group();
  private readonly focusGroup = new THREE.Group();
  private readonly starGroup = new THREE.Group();
  private readonly labels: Graph3DLabelLayer;
  private readonly nebulaTexture = makeRadialTexture();
  private readonly ringTexture = makeRingTexture();
  private readonly selectionRing: THREE.Sprite;
  private readonly hoverRing: THREE.Sprite;
  private readonly starMaterial: THREE.ShaderMaterial;
  private resizeObserver: ResizeObserver | null = null;

  private visibleGraph: VisibleGraph | null = null;
  private style: ResolvedStyle = getDefaultStyle();
  private groups: GroupRule[] = [];
  private states: GraphStates | null = null;
  private layout: Graph3DLayout | null = null;
  private vault: VaultObjects | null = null;
  private focusObjects: FocusObjects | null = null;
  private focusId: string | null = null;
  private arcsKey = "";
  private hoverNodeId: string | null = null;
  private hoveredId: string | null = null;
  private labelMode: GraphLabelMode = "zoom";
  private nodeFontSizeMultiplier = 1;
  private nodeSizeMultiplier = 2;
  private frame = 0;
  private animTime = 0;
  private lastFrame = performance.now();
  private cssW = 1;
  private cssH = 1;
  private uScale = 900;
  private cssScale = 450;
  private readonly pv = new THREE.Matrix4();
  private readonly pvArr: number[] = new Array<number>(16).fill(0);
  private firstLayout = true;
  private destroyed = false;

  constructor(private readonly opts: Graph3DRendererOptions) {
    this.labels = new Graph3DLabelLayer(opts.labelLayer, opts.tooltip);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(new THREE.Color(), 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.domElement.className = "graph-canvas-3d";
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    this.renderer.domElement.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab;";
    opts.container.appendChild(this.renderer.domElement);

    this.cam = new Graph3DCamera({
      domElement: this.renderer.domElement,
      getLayout: () => this.layout,
      getAspect: () => this.cssW / this.cssH,
      isFocused: () => this.focusId !== null,
      onFocus: (nodeId) => {
        this.focusId = nodeId;
        this.arcsKey = "";
        this.applyStates();
        this.opts.onLockChange({
          locked: true,
          title: this.visibleGraph?.nodeInfo[nodeId]?.title,
        });
      },
      onRelease: () => {
        this.focusId = null;
        this.arcsKey = "";
        this.clearFocusObjects();
        this.applyStates();
        this.opts.onLockChange({ locked: false });
      },
    });
    this.camera = this.cam.camera;
    const palette = paletteOf(this.style);
    this.selectionRing = this.makeRingSprite(palette.labelActive, 0.62);
    this.hoverRing = this.makeRingSprite(palette.labelActive, 0.5);
    const stars = createStarfieldObjects();
    this.starMaterial = stars.material;
    this.starGroup.add(stars.group);
    this.scene.add(this.vaultGroup, this.focusGroup, this.starGroup);

    this.input = new Graph3DInput({
      container: opts.container,
      domElement: this.renderer.domElement,
      labels: this.labels,
      getPickContext: () =>
        this.layout
          ? {
              layout: this.layout,
              states: this.states,
              focusId: this.focusId,
              pv: this.pvArr,
              width: this.cssW,
              height: this.cssH,
              cssScale: this.cssScale,
              sizeScale: this.sizeScale(),
            }
          : null,
      getNodeInfo: (id) => this.visibleGraph?.nodeInfo[id],
      cancelForPointer: () => this.cam.cancelFlightForPointer(),
      isFlying: () => this.cam.isFlying(),
      onHover: (id) => this.opts.onHover(id),
      onNodeClick: (detail) => this.opts.onNodeClick(detail),
      onBackgroundClick: (detail) => this.opts.onBackgroundClick(detail),
      onBackgroundRelease: () => {
        if (this.focusId !== null) {
          this.cam.releaseFocus({ fit: true, canonical: false, duration: 700 });
        }
      },
      onEscape: () => this.cam.handleEscape(),
      onPointerDown: () => {},
    });
    window.addEventListener("resize", this.onWindowResize);
    if ("ResizeObserver" in window) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(opts.container);
    }
    this.resize();
    this.frame = requestAnimationFrame(this.animate);
  }

  // ── Public property setters ─────────────────────────────────────────────

  setVisibleGraph(visibleGraph: VisibleGraph | null): void {
    const previousFocusPos = this.focusWorldPosition();
    const hadLayout = this.layout !== null;
    this.visibleGraph = visibleGraph;
    this.layout =
      visibleGraph && visibleGraph.nodes.length > 0
        ? computeGraph3DLayout(visibleGraph)
        : null;
    this.labels.clear();
    disposeGroup(this.vaultGroup);
    this.clearFocusObjects();
    this.vault = null;
    if (!this.layout) {
      this.focusId = null;
      this.arcsKey = "";
      return;
    }
    this.labels.setClusters(this.layout.clusters);
    this.buildVault();
    if (this.focusId && !this.layout.byId.has(this.focusId))
      this.focusId = null;
    this.arcsKey = "";
    this.applyStates();
    if (!hadLayout && this.firstLayout) {
      this.firstLayout = false;
      this.cam.startIntro();
    } else if (previousFocusPos && this.focusId) {
      const next = this.focusWorldPosition();
      if (next) {
        const delta = next.clone().sub(previousFocusPos);
        this.cam.camera.position.add(delta);
        this.cam.controls.target.add(delta);
        this.cam.controls.update();
      }
    }
  }

  setStyle(style: ResolvedStyle, groups: GroupRule[]): void {
    this.style = style;
    this.groups = groups;
    const ringColor = paletteOf(style).labelActive;
    this.selectionRing.material.color.set(ringColor);
    this.hoverRing.material.color.set(ringColor);
    if (this.layout && this.visibleGraph) {
      disposeGroup(this.vaultGroup);
      this.vault = null;
      this.clearFocusObjects();
      this.arcsKey = "";
      this.buildVault();
      this.applyStates();
    }
  }

  setStates(states: GraphStates | null): void {
    this.states = states;
    this.applyStates();
  }

  setHoverNode(id: string | null): void {
    this.hoverNodeId = id;
    if (this.input.pointerHoveredId() === null) this.labels.hideTooltip();
    this.updateHoverCursor();
  }

  setLabelOptions(options: {
    labelMode: GraphLabelMode;
    labels: unknown;
    nodeFontSizeMultiplier: number;
  }): void {
    this.labelMode = options.labelMode;
    this.nodeFontSizeMultiplier = options.nodeFontSizeMultiplier;
  }

  setNodeSizeMultiplier(value: number): void {
    this.nodeSizeMultiplier = Number.isFinite(value) ? value : 2;
    if (this.layout) {
      this.buildVault();
      this.applyStates();
    }
  }

  setLinkWidthMultiplier(value: number): void {
    void value;
  }

  setAnimateLinks(value: LinkAnimation): void {
    void value;
  }

  setAutoOrbit(enabled: boolean): void {
    this.cam.setAutoOrbit(enabled);
  }

  centerOnNode(
    nodeId: string,
    zoom?: number,
    duration = 300,
    neighborIds?: string[],
  ): void {
    this.cam.centerOnNode(nodeId, zoom, duration, neighborIds);
  }

  zoomToFit(duration = 500): void {
    this.cam.zoomToFit(duration);
  }

  resetView(duration = 500): void {
    this.cam.resetView(duration);
  }

  zoom(zoom: number, duration = 300): void {
    this.cam.zoom(zoom, duration);
  }

  zoomBy(factor: number, duration = 300): void {
    this.cam.zoomBy(factor, duration);
  }

  handleEscape(): void {
    this.cam.handleEscape();
  }

  // ── Vault building & per-frame state ────────────────────────────────────

  private sizeScale(): number {
    return clamp(this.nodeSizeMultiplier / 2, 0.25, 2.5);
  }

  private buildVault(): void {
    if (!this.layout || !this.visibleGraph) return;
    disposeGroup(this.vaultGroup);
    this.vault = buildVaultObjects({
      layout: this.layout,
      nodeInfo: this.visibleGraph.nodeInfo,
      style: this.style,
      groups: this.groups,
      nebulaTexture: this.nebulaTexture,
      sizeScale: this.sizeScale(),
    });
    this.vaultGroup.add(
      this.vault.cores,
      this.vault.haloPoints,
      this.vault.linkLines,
      ...this.vault.nebulas.map((n) => n.sprite),
    );
    this.starGroup.scale.setScalar(
      Math.max(0.6, (this.layout.boundsRadius * 3.6) / 1000),
    );
    this.updateScales();
  }

  private makeRingSprite(color: string, opacity: number): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({
      map: this.ringTexture,
      color: new THREE.Color(color),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 8;
    this.scene.add(sprite);
    return sprite;
  }

  private clearFocusObjects(): void {
    disposeGroup(this.focusGroup);
    this.focusObjects = null;
  }

  private focusWorldPosition(): THREE.Vector3 | null {
    if (!this.layout || !this.focusId) return null;
    const idx = this.layout.byId.get(this.focusId);
    if (idx === undefined) return null;
    const n = this.layout.nodes[idx];
    return new THREE.Vector3(n.x, n.y, n.z);
  }

  private applyStates(): void {
    const layout = this.layout;
    const vault = this.vault;
    if (!layout || !vault) return;
    const nodeStates = this.states?.nodeStates;
    const highlighted = new Set<string>();
    let lessened = 0;
    let regular = 0;
    if (nodeStates) {
      for (const [id, state] of nodeStates) {
        if (state === "highlighted") highlighted.add(id);
        else if (state === "regular") regular++;
        else lessened++;
      }
    }
    const focusActive = highlighted.size > 0;
    const searchDimmed = !focusActive && lessened > 0;
    const denseFocus = focusActive && regular > 200;
    const neighbourCount = Math.max(1, regular);
    const neighbourF = clamp(9 / Math.sqrt(neighbourCount), 1.2, 6);
    const neighbourSizeF = clamp(1.3 + 4 / neighbourCount, 1.3, 1.9);
    const sizeScale = this.sizeScale();
    const dimGlow = 0.9 * layout.markScale;
    const intensity = typedAttr(vault.haloGeo, "aIntensity");
    const sizeAttr = typedAttr(vault.haloGeo, "aSize");
    const coreColor = vault.cores.instanceColor?.array as
      Float32Array | undefined;
    const matrix = new THREE.Matrix4();
    for (const node of layout.nodes) {
      const state = nodeStates?.get(node.id) ?? "regular";
      let haloI = node.baseIntensity;
      let haloSize = node.glowSize * sizeScale;
      let coreFactor = node.isMissing ? 0 : 1;
      if (focusActive) {
        if (state === "highlighted") {
          haloI *= 2.8;
          haloSize *= 1.55;
          coreFactor = node.isMissing
            ? 0
            : !denseFocus || node.isTag
              ? 1
              : 0.72;
        } else if (state === "regular") {
          if (denseFocus) {
            haloI *= 1.0;
            haloSize *= 0.8;
            coreFactor = node.isMissing ? 0 : 0.72;
          } else {
            haloI *= neighbourF;
            haloSize *= neighbourSizeF;
            coreFactor = node.isMissing ? 0 : 1;
          }
        } else {
          haloI *= 2.0;
          haloSize = dimGlow;
          coreFactor = 0;
        }
      } else if (searchDimmed && state === "lessened") {
        haloI *= 1.5;
        haloSize = dimGlow;
        coreFactor = 0;
      }
      intensity[node.index] = haloI;
      sizeAttr[node.index] = haloSize;
      if (coreColor) {
        coreColor[node.index * 3] = vault.baseColors[node.index * 3];
        coreColor[node.index * 3 + 1] = vault.baseColors[node.index * 3 + 1];
        coreColor[node.index * 3 + 2] = vault.baseColors[node.index * 3 + 2];
      }
      const r = node.radius * sizeScale * coreFactor;
      matrix.makeScale(r, r, r);
      matrix.setPosition(node.x, node.y, node.z);
      vault.cores.setMatrixAt(node.index, matrix);
    }
    vault.cores.instanceMatrix.needsUpdate = true;
    if (vault.cores.instanceColor) vault.cores.instanceColor.needsUpdate = true;
    markAttr(vault.haloGeo, "aIntensity");
    markAttr(vault.haloGeo, "aSize");
    vault.linkLines.visible = !focusActive;
    vault.linkMaterial.opacity = searchDimmed ? 0.25 : 1;
    for (const n of vault.nebulas) {
      n.sprite.material.opacity =
        n.baseOpacity *
        (focusActive ? (denseFocus ? 0.5 : 0.16) : searchDimmed ? 0.35 : 1);
    }
    this.updateFocusArcs(focusActive);
  }

  private updateFocusArcs(focusActive: boolean): void {
    const layout = this.layout;
    if (!layout || !this.vault) return;
    const focused =
      focusActive &&
      this.focusId !== null &&
      layout.byId.has(this.focusId) &&
      this.states?.nodeStates.get(this.focusId) === "highlighted";
    if (!focused) {
      if (this.focusObjects) this.clearFocusObjects();
      this.arcsKey = "";
      return;
    }
    const focusIndex = layout.byId.get(this.focusId as string);
    if (focusIndex === undefined) return;
    const key = `${layout.seed}:${this.focusId}:${layout.fileCount}:${this.sizeScale()}`;
    if (this.arcsKey === key && this.focusObjects) return;
    this.clearFocusObjects();
    const objects = buildFocusObjects(
      layout,
      focusIndex,
      this.style,
      this.sizeScale(),
    );
    this.focusObjects = objects;
    this.focusGroup.add(objects.group);
    this.arcsKey = key;
    this.updateScales();
  }

  // ── Frame helpers ───────────────────────────────────────────────────────

  private updateScales(): void {
    const pr = this.renderer.getPixelRatio();
    this.uScale =
      this.renderer.domElement.height / (2 * Math.tan(HALF_FOV_RAD));
    this.cssScale = this.cssH / (2 * Math.tan(HALF_FOV_RAD));
    const applyHalo = (mat: THREE.ShaderMaterial): void => {
      const u = mat.uniforms;
      if (u.uScale) (u.uScale as { value: number }).value = this.uScale;
      if (u.uMaxPointSize)
        (u.uMaxPointSize as { value: number }).value = 200 * pr;
    };
    if (this.vault) applyHalo(this.vault.haloMaterial);
    applyHalo(this.starMaterial);
    this.focusGroup.traverse((obj) => {
      const mat = (obj as THREE.Points).material as
        THREE.ShaderMaterial | undefined;
      if (!mat || !mat.uniforms) return;
      if (mat.uniforms.uScale)
        (mat.uniforms.uScale as { value: number }).value = this.uScale;
      if (mat.uniforms.uMaxPointSize)
        (mat.uniforms.uMaxPointSize as { value: number }).value = 200 * pr;
      if (mat.uniforms.uMinPoint)
        (mat.uniforms.uMinPoint as { value: number }).value = 2.6 * pr;
      if (mat.uniforms.uMaxPoint)
        (mat.uniforms.uMaxPoint as { value: number }).value = 20 * pr;
    });
  }

  private updateCameraMatrix(): void {
    this.camera.updateMatrixWorld();
    this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert();
    this.pv.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    this.pv.toArray(this.pvArr);
  }

  private resize(): void {
    if (this.destroyed) return;
    const w = Math.max(1, this.opts.container.clientWidth);
    const h = Math.max(1, this.opts.container.clientHeight);
    this.cssW = w;
    this.cssH = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.updateScales();
  }

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private updateHoverCursor(): void {
    const hover = this.input.pointerHoveredId() ?? this.hoverNodeId;
    if (hover === this.hoveredId) return;
    this.hoveredId = hover;
    if (this.input.pointerHoveredId() === null) this.labels.hideTooltip();
    this.renderer.domElement.style.cursor = hover ? "pointer" : "grab";
  }

  private updateLabels(): void {
    const layout = this.layout;
    if (!layout || !this.visibleGraph) return;
    const distance = Math.max(
      1,
      this.camera.position.distanceTo(this.cam.controls.target),
    );
    const aspect = Math.max(0.66, this.cssW / this.cssH);
    this.labels.update({
      layout,
      nodeInfo: this.visibleGraph.nodeInfo,
      viewProjection: this.pvArr,
      width: this.cssW,
      height: this.cssH,
      cssScale: this.cssScale,
      sizeScale: this.sizeScale(),
      states: this.states,
      style: this.style,
      labelMode: this.labelMode,
      nodeFontSizeMultiplier: this.nodeFontSizeMultiplier,
      labelZoom:
        this.focusId !== null
          ? Math.max(1.3, overviewDistance3D(layout, aspect) / distance)
          : overviewDistance3D(layout, aspect) / distance,
      focused: this.focusId !== null,
    });
  }

  private updateRings(): void {
    const layout = this.layout;
    const focusActive =
      this.focusId !== null &&
      this.states?.nodeStates.get(this.focusId) === "highlighted";
    if (layout && focusActive && this.focusId) {
      const idx = layout.byId.get(this.focusId);
      const node = idx !== undefined ? layout.nodes[idx] : null;
      if (node) {
        this.selectionRing.visible = true;
        this.selectionRing.position.set(node.x, node.y, node.z);
        const base = Math.max(node.radius * this.sizeScale() * 6.2, 2.8);
        const pulse =
          1 +
          (this.reducedMotion() ? 0 : 0.055 * Math.sin(this.animTime * 2.6));
        this.selectionRing.scale.setScalar(base * pulse);
      } else {
        this.selectionRing.visible = false;
      }
    } else {
      this.selectionRing.visible = false;
    }
    const hover = this.input.pointerHoveredId() ?? this.hoverNodeId;
    if (layout && hover && hover !== this.focusId) {
      const idx = layout.byId.get(hover);
      const node = idx !== undefined ? layout.nodes[idx] : null;
      if (node) {
        this.hoverRing.visible = true;
        this.hoverRing.position.set(node.x, node.y, node.z);
        this.hoverRing.scale.setScalar(
          Math.max(node.radius * this.sizeScale() * 8.5, 3.2),
        );
      } else {
        this.hoverRing.visible = false;
      }
    } else {
      this.hoverRing.visible = false;
    }
  }

  private reducedMotion(): boolean {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  // ── Export, keyboard data and teardown ──────────────────────────────────

  exportImage(): string | null {
    if (!this.layout || !this.vault) return null;
    this.updateCameraMatrix();
    this.input.update();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    if (src.width === 0 || src.height === 0) return null;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    const background = this.style.background || getCSSVar("--graph-bg");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0);
    this.labels.drawExport(ctx, background);
    return out.toDataURL("image/png");
  }

  keyboardNodes(): Array<{ id: string; x: number; y: number }> {
    if (!this.layout) return [];
    this.updateCameraMatrix();
    return projectLayoutNodes(
      this.layout,
      this.pvArr,
      this.cssW,
      this.cssH,
    ).map((n) => ({ id: n.id, x: n.x, y: n.y }));
  }

  visibleNodeIds(): Set<string> {
    const out = new Set<string>();
    for (const node of this.layout?.nodes ?? []) out.add(node.id);
    return out;
  }

  private readonly animate = (now: number): void => {
    if (this.destroyed) return;
    this.frame = requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.animTime += dt;
    this.cam.update(now, dt);
    this.updateCameraMatrix();
    this.input.update();
    this.updateHoverCursor();
    this.updateLabels();
    this.updateRings();
    if (this.focusObjects?.sparkMaterial) {
      const u = this.focusObjects.sparkMaterial.uniforms;
      if (u.uTime) (u.uTime as { value: number }).value = this.animTime;
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frame);
    window.removeEventListener("resize", this.onWindowResize);
    this.resizeObserver?.disconnect();
    this.input.dispose();
    this.cam.dispose();
    disposeGroup(this.vaultGroup);
    disposeGroup(this.focusGroup);
    disposeGroup(this.starGroup);
    this.nebulaTexture.dispose();
    this.ringTexture.dispose();
    this.labels.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
