/**
 * Adapter between the graph shell (graph-canvas.ts / foam-graph.ts) and the
 * lazy 2D canvas engine. Keeps the existing renderer option and method surface
 * while the engine lives in the on-demand graph-engine bundle.
 */
import type {
  Graph2DEngine,
  Graph2DEngineFactory,
  Graph2DEngineOptions,
  Graph2DLabelOptions,
} from "./graph-2d-engine-contract";

export type {
  Graph2DEngine,
  Graph2DEngineFactory,
  Graph2DEngineOptions,
  Graph2DLabelOptions,
};
export type Graph2DRendererOptions = Graph2DEngineOptions;

export class Graph2DRenderer implements Graph2DEngine {
  constructor(private readonly engine: Graph2DEngine) {}

  setVisibleGraph(
    visibleGraph: Parameters<Graph2DEngine["setVisibleGraph"]>[0],
  ): void {
    this.engine.setVisibleGraph(visibleGraph);
  }

  setStates(states: Parameters<Graph2DEngine["setStates"]>[0]): void {
    this.engine.setStates(states);
  }

  setStyle(
    style: Parameters<Graph2DEngine["setStyle"]>[0],
    groups?: Parameters<Graph2DEngine["setStyle"]>[1],
  ): void {
    this.engine.setStyle(style, groups);
  }

  setForces(forces: Parameters<Graph2DEngine["setForces"]>[0]): void {
    this.engine.setForces(forces);
  }

  setLabelOptions(options: Graph2DLabelOptions): void {
    this.engine.setLabelOptions(options);
  }

  setNodeSizeMultiplier(multiplier: number): void {
    this.engine.setNodeSizeMultiplier(multiplier);
  }

  setLinkWidthMultiplier(multiplier: number): void {
    this.engine.setLinkWidthMultiplier(multiplier);
  }

  setAnimateLinks(
    animation: Parameters<Graph2DEngine["setAnimateLinks"]>[0],
  ): void {
    this.engine.setAnimateLinks(animation);
  }

  setReducedMotion(enabled: boolean): void {
    this.engine.setReducedMotion(enabled);
  }

  setMaxFitZoom(maxFitZoom: number | null): void {
    this.engine.setMaxFitZoom(maxFitZoom);
  }

  setHoverNode(id: string | null): void {
    this.engine.setHoverNode(id);
  }

  setKeyboardFocus(id: string | null): void {
    this.engine.setKeyboardFocus(id);
  }

  centerOnNode(
    nodeId: string,
    zoom?: number,
    duration = 300,
    neighborIds?: string[],
  ): void {
    this.engine.centerOnNode(nodeId, zoom, duration, neighborIds);
  }

  centerOnPoint(x: number, y: number, duration = 120): void {
    this.engine.centerOnPoint(x, y, duration);
  }

  replayEntrance(): void {
    this.engine.replayEntrance();
  }

  keyboardNodes(): Array<{ id: string; x: number; y: number }> {
    return this.engine.keyboardNodes();
  }

  visibleNodeIds(): Set<string> {
    return this.engine.visibleNodeIds();
  }

  nodeScreenPosition(nodeId: string): { x: number; y: number } | null {
    return this.engine.nodeScreenPosition(nodeId);
  }

  zoomToFit(duration = 500): void {
    this.engine.zoomToFit(duration);
  }

  resetView(duration = 500): void {
    this.engine.resetView(duration);
  }

  zoom(zoom: number, duration = 300): void {
    this.engine.zoom(zoom, duration);
  }

  zoomBy(factor: number, duration = 300): void {
    this.engine.zoomBy(factor, duration);
  }

  zoomPercent(): number {
    return this.engine.zoomPercent();
  }

  exportImage(): string | null {
    return this.engine.exportImage();
  }

  sparkCount(): number {
    return this.engine.sparkCount();
  }

  arcCount(): number {
    return this.engine.arcCount();
  }

  dispose(): void {
    this.engine.dispose();
  }
}
