/**
 * Contract between the graph shell (graph-canvas.ts / graph-2d-renderer.ts)
 * and the lazy graph-engine bundle (graph-engine.ts). The engine entry exposes
 * a factory on `window.FLOW_GRAPH_ENGINE`; the shell owns loading it.
 */
import type { GraphLabelMode } from "../../../../shared/messageTypes";
import type { GroupRule } from "../protocol";
import type { VisibleGraph } from "./graph-view-model";
import type {
  Forces,
  GraphStates,
  Labels,
  LinkAnimation,
  ResolvedStyle,
} from "./types";

export interface Graph2DEngineOptions {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  labelCanvas: HTMLCanvasElement;
  tooltip: HTMLElement;
  onHover: (id: string | null) => void;
  onNodeClick: (detail: { nodeId: string; append: boolean }) => void;
  onBackgroundClick: (detail: { append: boolean }) => void;
  onZoom: (percent: number) => void;
}

export interface Graph2DLabelOptions {
  labelMode: GraphLabelMode;
  labels: Labels;
  nodeFontSizeMultiplier: number;
}

export interface Graph2DEngine {
  setVisibleGraph(visibleGraph: VisibleGraph | null): void;
  setStates(states: GraphStates | null): void;
  setStyle(style: ResolvedStyle, groups?: GroupRule[]): void;
  setForces(forces: Forces): void;
  setLabelOptions(options: Graph2DLabelOptions): void;
  setNodeSizeMultiplier(multiplier: number): void;
  setLinkWidthMultiplier(multiplier: number): void;
  setAnimateLinks(animation: LinkAnimation): void;
  setReducedMotion(enabled: boolean): void;
  setMaxFitZoom(maxFitZoom: number | null): void;
  setHoverNode(id: string | null): void;
  setKeyboardFocus(id: string | null): void;
  centerOnNode(
    nodeId: string,
    zoom?: number,
    duration?: number,
    neighborIds?: string[],
  ): void;
  centerOnPoint(x: number, y: number, duration?: number): void;
  replayEntrance(): void;
  keyboardNodes(): Array<{ id: string; x: number; y: number }>;
  visibleNodeIds(): Set<string>;
  nodeScreenPosition(nodeId: string): { x: number; y: number } | null;
  zoomToFit(duration?: number): void;
  resetView(duration?: number): void;
  zoom(zoom: number, duration?: number): void;
  zoomBy(factor: number, duration?: number): void;
  zoomPercent(): number;
  exportImage(): string | null;
  sparkCount(): number;
  arcCount(): number;
  dispose(): void;
}

export type Graph2DEngineFactory = (
  options: Graph2DEngineOptions,
) => Graph2DEngine;
