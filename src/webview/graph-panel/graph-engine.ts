/**
 * Lazy 2D graph-engine entry (spec 221). Exposes the engine factory as the
 * global `FLOW_GRAPH_ENGINE`; graph-canvas.ts injects this bundle on first
 * 2D/Folders mount with the page CSP nonce.
 */
import "../shared/layers.css";
import { createGraph2DCanvasEngine } from "./foam/lib/graph-2d-canvas-engine";
import type { Graph2DEngineFactory } from "./foam/lib/graph-2d-engine-contract";

const factory: Graph2DEngineFactory = (options) =>
  createGraph2DCanvasEngine(options);

(
  globalThis as typeof globalThis & { FLOW_GRAPH_ENGINE?: Graph2DEngineFactory }
).FLOW_GRAPH_ENGINE = factory;
